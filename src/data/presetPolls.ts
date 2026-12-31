import {
  PollStation,
  Candidate,
  PollChannelData,
  PollTheme,
  ResultVisibility,
  DELETED_IMAGE_SENTINEL,
  isDeletedImageSentinel,
  sanitizeCandidateImageUrl,
  normalizePollTheme,
  normalizeResultVisibility,
  parsePollThemeAndDescription,
  encodePollDescriptionWithTheme,
} from '../types';
import { supabase, isSupabaseConfigured, ensureAnonymousAuth, GuestbookEntry } from '../lib/supabase';
import {
  getCinemaPresetPosterDataUrl,
  getLocalCandidatePoster,
  isLocalCandidatePosterDeleted,
  saveLocalCandidatePostersForPoll,
} from '../utils/candidateImage';

const ADJECTIVES = [
  '소신 있는',
  '진지한',
  '배고픈',
  '칼퇴를 꿈꾸는',
  '민주적인',
  '공정한',
  '설레는',
  '행복한',
  '신중한',
  '정의로운',
  '열정적인',
  '당당한',
  '새벽투표러',
  '눈부신',
  '현명한',
  '용기 있는',
];

const NOUNS = [
  '위원장',
  '상임위원',
  '부위원장',
  '간사',
  '반장',
  '유권자',
  '주권자',
  '한표러',
  '참정권자',
  '점심위원',
  '민주시민',
  '투표왕',
  '기표소 암행어사',
  '투표함 파수꾼',
  '의사결정자',
  '행동하는시민',
  '희망의한표',
];

export const BETA_DISCLAIMER_TEXT =
  '※ [BETA] 본 서비스는 일상 의사결정 및 투표 절차 체험용 모의투표 웹앱이며, 실제 공직선거나 여론조사와 무관합니다.';

export const FORBIDDEN_POLITICAL_KEYWORDS = [
  // 1. 역대 대한민국 대통령
  '이승만',
  '윤보선',
  '박정희',
  '최규하',
  '전두환',
  '노태우',
  '김영삼',
  '김대중',
  '노무현',
  '이명박',
  '박근혜',
  '문재인',
  '윤석열',

  // 2. 국민의힘 주요 지도부 및 당대표급 인사
  '한동훈',
  '추경호',
  '황우여',
  '정진석',
  '권성동',
  '주호영',
  '인요한',
  '장동혁',
  '김재원',
  '김민전',
  '진종오',
  '윤상현',
  '권영세',
  '배현진',
  '김기현',
  '오세훈',
  '홍준표',
  '안철수',
  '유승민',
  '원희룡',
  '나경원',

  // 3. 야당 주요 지도부 및 유력 정치인
  '이재명',
  '박찬대',
  '김민석',
  '전현희',
  '한언석',
  '천하람',
  '허은아',
  '황운하',
  '신장식',
  '정청래',
  '추미애',
  '김동연',
  '우원식',
  '조국',
  '이준석',
  '용혜인',
  '김재연',
  '김건희',
  '한덕수',

  // 4. 직책 / 선거
  '대통령',
  '국회의원',
  '도지사',
  '시장',
  '구청장',
  '군수',
  '장관',
  '총리',
  '비례대표',
  '공천',
  '선거',
  '대선',
  '총선',
  '지선',
  '보궐',
  '출마',
  '선거운동',
  '공직선거',
  '국회',
  '청와대',
  '용산',
  '정치인',

  // 5. 정당 / 진영
  '민주당',
  '국민의힘',
  '조국혁신당',
  '개혁신당',
  '진보당',
  '정의당',
  '기본소득당',
  '보수',
  '진보',
  '좌파',
  '우파',
  '여당',
  '야당',
  '정당',

  // 6. 민감 정치 이슈
  '탄핵',
  '지지율',
  '여론조사',
  '특검',
  '구속',
  '계엄',
  '하야',
  '정권',
  '비대위',
  '당대표',
  '원내대표',
  '비상계엄',
];

export function checkPoliticalContent(texts: string[]): { hasForbidden: boolean; keyword?: string } {
  const combined = texts.join(' ').toLowerCase();
  const stripped = combined.replace(/[\s\-_.,/]+/g, '');

  for (const keyword of FORBIDDEN_POLITICAL_KEYWORDS) {
    const kw = keyword.toLowerCase();
    const kwStripped = kw.replace(/[\s\-_.,/]+/g, '');
    if (combined.includes(kw) || (kwStripped.length >= 2 && stripped.includes(kwStripped))) {
      return { hasForbidden: true, keyword };
    }
  }
  return { hasForbidden: false };
}

export function generateRandomNickname(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${adj} ${noun} #${num}`;
}

// Fixed seasonal deadlines for limited-time official polls
const OFFICIAL_WINTER_SNACKS_DEADLINE = new Date('2027-02-28T23:59:59+09:00').getTime();
const OFFICIAL_DINNER_DEADLINE = new Date(2026, 11, 31, 23, 59, 0).getTime();

export const REMOVED_OFFICIAL_POLL_IDS = new Set(['poll-monday11']);

export function isRemovedOfficialPoll(
  poll?: { id?: string | null; title?: string | null } | null
): boolean {
  if (!poll) return false;
  const id = typeof poll.id === 'string' ? poll.id.trim() : '';
  const title = typeof poll.title === 'string' ? poll.title : '';
  if (id && REMOVED_OFFICIAL_POLL_IDS.has(id)) return true;
  if (title.includes('월요일 11시 출근제')) return true;
  return false;
}

const WINTER_SNACKS_GRID_SRC = '/images/winter-snacks.jpg';
const LUNCH_MENUS_GRID_SRC = '/images/lunch-menus.png';
const DINNER_MENUS_GRID_SRC = '/images/dinner-menus.png';

export const FEATURED_CINEMA_POLL_ID = 'poll-cinema-tolerance';
export const FEATURED_CINEMA_DEFAULT_ADMIN_PIN = '1234';
const FEATURED_CINEMA_INITIAL_DEADLINE = new Date('2027-01-15T23:59:59+09:00').getTime();
const STORAGE_KEY_DELETED_FEATURED_CINEMA = 'vps_deleted_featured_cinema_v1';

export function isFeaturedCinemaPollDeletedLocally(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEY_DELETED_FEATURED_CINEMA) === 'true';
  } catch {
    return false;
  }
}

export function resolveFeaturedCinemaDefaultPoster(
  candidateId?: string | null,
  title?: string | null,
  symbolNumber?: number
): string | undefined {
  const id = (candidateId || '').trim();
  const t = (title || '').trim();
  if (id === 'poll-cinema-tolerance-c1' || t.includes('가능한 사랑') || symbolNumber === 1) {
    return getCinemaPresetPosterDataUrl('possible_love') || undefined;
  }
  if (id === 'poll-cinema-tolerance-c2' || t.includes('헤어질 결심') || symbolNumber === 2) {
    return getCinemaPresetPosterDataUrl('decision_to_leave') || undefined;
  }
  if (id === 'poll-cinema-tolerance-c3' || t.includes('사랑의 블랙홀') || symbolNumber === 3) {
    return getCinemaPresetPosterDataUrl('groundhog_day') || undefined;
  }
  if (id === 'poll-cinema-tolerance-c4' || t.includes('실버라이닝') || symbolNumber === 4) {
    return getCinemaPresetPosterDataUrl('silver_linings') || undefined;
  }
  return undefined;
}

export function buildDefaultFeaturedCinemaPoll(): PollStation {
  return {
    id: FEATURED_CINEMA_POLL_ID,
    title: '[인문스테디-똘레랑스] 번개 영화모임 상영작 투표',
    theme: 'cinema',
    description:
      "모임과 뒤풀이에서 추천된 영화 4편 중 이번 번개에서 함께 보고 이야기 나누고 싶은 작품에 소중한 한 표('卜')를 찍어주세요!",
    category: 'public',
    adminPin: FEATURED_CINEMA_DEFAULT_ADMIN_PIN,
    maxVoters: 100,
    createdAt: '2026-12-30',
    isOfficial: false,
    isCustom: true,
    durationHours: 72,
    expiresAt: FEATURED_CINEMA_INITIAL_DEADLINE,
    resultVisibility: 'realtime',
    candidates: [
      {
        id: 'poll-cinema-tolerance-c1',
        symbolNumber: 1,
        party: '이창동 감독 · 드라마',
        title: '가능한 사랑 (2026)',
        subtitle:
          '해고 노동자 부부가 다큐멘터리 촬영에 응하며 감독 부부와 얽히는 이야기. 서로 다른 삶의 조건 속에서 이해와 사랑이 과연 가능한지 묻는 신작 (전도연·설경구·조인성·조여정)',
        badgeColor: 'blue',
        accentBg: '#0284C7',
        description:
          '해고 노동자 부부가 다큐멘터리 촬영에 응하며 감독 부부와 얽히는 이야기. 서로 다른 삶의 조건 속에서 이해와 사랑이 과연 가능한지 묻는 신작 (전도연·설경구·조인성·조여정)',
        votes: 0,
        imageUrl: resolveFeaturedCinemaDefaultPoster('poll-cinema-tolerance-c1', '가능한 사랑 (2026)', 1),
      },
      {
        id: 'poll-cinema-tolerance-c2',
        symbolNumber: 2,
        party: '박찬욱 감독 · 미스터리 멜로',
        title: '헤어질 결심 (2022)',
        subtitle:
          '산 정상 추락 변사 사건을 맡은 형사 해준(박해일)이 사망자의 아내 서래(탕웨이)를 만나 의심과 관심을 동시에 품게 되는 여운 짙은 서스펜스 멜로',
        badgeColor: 'teal',
        accentBg: '#0F766E',
        description:
          '산 정상 추락 변사 사건을 맡은 형사 해준(박해일)이 사망자의 아내 서래(탕웨이)를 만나 의심과 관심을 동시에 품게 되는 여운 짙은 서스펜스 멜로',
        votes: 0,
        imageUrl: resolveFeaturedCinemaDefaultPoster('poll-cinema-tolerance-c2', '헤어질 결심 (2022)', 2),
      },
      {
        id: 'poll-cinema-tolerance-c3',
        symbolNumber: 3,
        party: '로맨틱 코미디 · 타임루프',
        title: '사랑의 블랙홀 (1993)',
        subtitle:
          '자고 일어나면 매일 똑같은 날, 똑같은 장소에서 눈을 뜨는 기상캐스터가 반복되는 하루 속에서 삶의 태도와 진정한 사랑을 깨달아가는 유쾌하고 철학적인 명작 (빌 머레이·앤디 맥도웰)',
        badgeColor: 'amber',
        accentBg: '#D97706',
        description:
          '자고 일어나면 매일 똑같은 날, 똑같은 장소에서 눈을 뜨는 기상캐스터가 반복되는 하루 속에서 삶의 태도와 진정한 사랑을 깨달아가는 유쾌하고 철학적인 명작 (빌 머레이·앤디 맥도웰)',
        votes: 0,
        imageUrl: resolveFeaturedCinemaDefaultPoster('poll-cinema-tolerance-c3', '사랑의 블랙홀 (1993)', 3),
      },
      {
        id: 'poll-cinema-tolerance-c4',
        symbolNumber: 4,
        party: '데이비드 O. 러셀 감독 · 로맨스 드라마',
        title: '실버라이닝 플레이북 (2012)',
        subtitle:
          '아내의 외도로 모든 걸 잃고 감정 조절이 서툰 남자 팻(브래들리 쿠퍼)이 상처 입은 솔직한 여자 티파니(제니퍼 로렌스)와 댄스 대회에 도전하며 먹구름 뒤 희망을 찾아가는 이야기',
        badgeColor: 'purple',
        accentBg: '#7C3AED',
        description:
          '아내의 외도로 모든 걸 잃고 감정 조절이 서툰 남자 팻(브래들리 쿠퍼)이 상처 입은 솔직한 여자 티파니(제니퍼 로렌스)와 댄스 대회에 도전하며 먹구름 뒤 희망을 찾아가는 이야기',
        votes: 0,
        imageUrl: resolveFeaturedCinemaDefaultPoster(
          'poll-cinema-tolerance-c4',
          '실버라이닝 플레이북 (2012)',
          4
        ),
      },
    ],
  };
}

export function hydrateFeaturedCinemaPollDefaults(poll: PollStation): PollStation {
  if (poll.id !== FEATURED_CINEMA_POLL_ID) return poll;
  return {
    ...poll,
    theme: poll.theme || 'cinema',
    adminPin: poll.adminPin || FEATURED_CINEMA_DEFAULT_ADMIN_PIN,
    isCustom: true,
    isOfficial: false,
    candidates: poll.candidates.map((c, idx) => {
      if (isDeletedImageSentinel(c.imageUrl) || isLocalCandidatePosterDeleted(c.id)) {
        return {
          ...c,
          imageUrl: undefined,
          imageCrop: undefined,
        };
      }
      const cleanDirect = sanitizeCandidateImageUrl(c.imageUrl);
      const localCachedPoster = getLocalCandidatePoster(c.id);
      const fallbackPoster = resolveFeaturedCinemaDefaultPoster(
        c.id,
        c.title,
        c.symbolNumber || idx + 1
      );
      return {
        ...c,
        imageUrl: cleanDirect || localCachedPoster || fallbackPoster,
      };
    }),
  };
}

export function prioritizeFeaturedCinemaPollFirst(polls: PollStation[]): PollStation[] {
  const idx = polls.findIndex((p) => p.id === FEATURED_CINEMA_POLL_ID);
  if (idx <= 0) return polls;
  const featured = polls[idx];
  return [featured, ...polls.slice(0, idx), ...polls.slice(idx + 1)];
}

export const PRESET_POLLS: PollStation[] = [
  {
    id: 'poll-winter-snacks',
    title: '겨울에 가장 먹고 싶은 간식은?',
    description:
      '찬 바람 불면 생각나는 겨울 대표 길거리 간식 8종! 사진으로 보고 내 최애 간식에 소중한 한 표를 찍어보세요.',
    category: 'public',
    maxVoters: 100,
    createdAt: '2026-11-27',
    isOfficial: true,
    isPermanent: false,
    expiresAt: OFFICIAL_WINTER_SNACKS_DEADLINE,
    resultVisibility: 'realtime',
    candidates: [
      {
        id: 'poll-winter-snacks-1',
        symbolNumber: 1,
        party: '겉바속촉당',
        title: '붕어빵 (팥·슈크림)',
        subtitle: '머리부터 꼬리까지 팥·슈크림 꽉 채운 겨울 근본 간식',
        badgeColor: 'amber',
        accentBg: '#F59E0B',
        description: '머리부터 꼬리까지 팥·슈크림 꽉 채운 겨울 근본 간식',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 0,
          row: 0,
          cols: 4,
          rows: 2,
          cropTop: 0.23,
          cropBottom: 0.46,
        },
      },
      {
        id: 'poll-winter-snacks-2',
        symbolNumber: 2,
        party: '꿀흐름주의당',
        title: '호떡 (씨앗·꿀)',
        subtitle: '고소한 씨앗과 달콤한 흑설탕 꿀이 입안에서 톡 터지는 맛',
        badgeColor: 'orange',
        accentBg: '#EA580C',
        description: '고소한 씨앗과 달콤한 흑설탕 꿀이 입안에서 톡 터지는 맛',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 1,
          row: 0,
          cols: 4,
          rows: 2,
          cropTop: 0.23,
          cropBottom: 0.46,
        },
      },
      {
        id: 'poll-winter-snacks-3',
        symbolNumber: 3,
        party: '속노란꿀당',
        title: '군고구마 (꿀 고구마)',
        subtitle: '김이 모락모락, 반으로 가르면 꿀이 흐르는 겨울 포만감 1위',
        badgeColor: 'purple',
        accentBg: '#7C3AED',
        description: '김이 모락모락, 반으로 가르면 꿀이 흐르는 겨울 포만감 1위',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 2,
          row: 0,
          cols: 4,
          rows: 2,
          cropTop: 0.23,
          cropBottom: 0.46,
        },
      },
      {
        id: 'poll-winter-snacks-4',
        symbolNumber: 4,
        party: '뜨끈한국물당',
        title: '어묵 (국물 한 컵)',
        subtitle: '찬 바람 부는 길거리에서 종이컵 국물 한 모금이면 추위 끝',
        badgeColor: 'blue',
        accentBg: '#0284C7',
        description: '찬 바람 부는 길거리에서 종이컵 국물 한 모금이면 추위 끝',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 3,
          row: 0,
          cols: 4,
          rows: 2,
          cropTop: 0.23,
          cropBottom: 0.46,
        },
      },
      {
        id: 'poll-winter-snacks-5',
        symbolNumber: 5,
        party: '호호불어당',
        title: '호빵 (단팥·야채)',
        subtitle: '찜기에서 갓 꺼낸 폭신한 반죽 속 단팥·야채의 정석',
        badgeColor: 'rose',
        accentBg: '#E11D48',
        description: '찜기에서 갓 꺼낸 폭신한 반죽 속 단팥·야채의 정석',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 0,
          row: 1,
          cols: 4,
          rows: 2,
          cropTop: 0.595,
          cropBottom: 0.845,
        },
      },
      {
        id: 'poll-winter-snacks-6',
        symbolNumber: 6,
        party: '당충전포근당',
        title: '핫초코 (마시멜로)',
        subtitle: '진한 코코아 위 사르르 녹아내리는 마시멜로의 달콤한 위로',
        badgeColor: 'amber',
        accentBg: '#78350F',
        description: '진한 코코아 위 사르르 녹아내리는 마시멜로의 달콤한 위로',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 1,
          row: 1,
          cols: 4,
          rows: 2,
          cropTop: 0.595,
          cropBottom: 0.845,
        },
      },
      {
        id: 'poll-winter-snacks-7',
        symbolNumber: 7,
        party: '단짠완벽당',
        title: '계란빵 (따끈하게)',
        subtitle: '달콤한 반죽 위 통째로 올라간 계란의 묵직한 단짠 조화',
        badgeColor: 'amber',
        accentBg: '#CA8A04',
        description: '달콤한 반죽 위 통째로 올라간 계란의 묵직한 단짠 조화',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 2,
          row: 1,
          cols: 4,
          rows: 2,
          cropTop: 0.595,
          cropBottom: 0.845,
        },
      },
      {
        id: 'poll-winter-snacks-8',
        symbolNumber: 8,
        party: '까먹는재미당',
        title: '군밤 (한 봉지)',
        subtitle: '고소하게 구워져 한 알씩 까먹다 보면 순삭되는 겨울 별미',
        badgeColor: 'emerald',
        accentBg: '#059669',
        description: '고소하게 구워져 한 알씩 까먹다 보면 순삭되는 겨울 별미',
        votes: 0,
        imageCrop: {
          src: WINTER_SNACKS_GRID_SRC,
          col: 3,
          row: 1,
          cols: 4,
          rows: 2,
          cropTop: 0.595,
          cropBottom: 0.845,
        },
      },
    ],
  },
  {
    id: 'poll-lunch',
    title: '제1회 오늘 점심 메뉴 모의투표',
    description: '오늘의 점심 메뉴를 민주적이고 공정하게 결정합니다.',
    category: 'public',
    maxVoters: 100,
    createdAt: '2026-11-07',
    isOfficial: true,
    isPermanent: true,
    expiresAt: undefined,
    resultVisibility: 'realtime',
    candidates: [
      {
        id: 'poll-lunch-1',
        symbolNumber: 1,
        party: '얼큰한국물당',
        title: '따끈한 김치찌개 정식',
        subtitle: '돼지고기 듬뿍 + 계란말이 + 솥밥',
        badgeColor: 'rose',
        accentBg: '#f43f5e',
        description: '한국인의 소울푸드! 얼큰하고 진한 국물과 두툼한 돼지고기의 환상 궁합',
        votes: 0,
        imageCrop: {
          src: LUNCH_MENUS_GRID_SRC,
          col: 0,
          row: 0,
          cols: 2,
          rows: 2,
          cropTop: 0.018,
          cropBottom: 0.482,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-lunch-2',
        symbolNumber: 2,
        party: '바삭한행복당',
        title: '바삭 수제 등심 돈가스',
        subtitle: '겉바속촉 100% 국내산 등심 + 특제 소스',
        badgeColor: 'blue',
        accentBg: '#3b82f6',
        description: '황금빛 튀김옷과 부드러운 육즙의 향연! 남녀노소 사랑받는 점심 1등 메뉴',
        votes: 0,
        imageCrop: {
          src: LUNCH_MENUS_GRID_SRC,
          col: 1,
          row: 0,
          cols: 2,
          rows: 2,
          cropTop: 0.018,
          cropBottom: 0.482,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-lunch-3',
        symbolNumber: 3,
        party: '건강한선택당',
        title: '아보카도 연어 포케볼',
        subtitle: '신선한 생연어 + 완숙 아보카도 + 현미밥',
        badgeColor: 'emerald',
        accentBg: '#10b981',
        description: '속 편하고 활력 넘치는 한 그릇! 고단백 슈퍼푸드로 채우는 든든한 하루',
        votes: 0,
        imageCrop: {
          src: LUNCH_MENUS_GRID_SRC,
          col: 0,
          row: 1,
          cols: 2,
          rows: 2,
          cropTop: 0.518,
          cropBottom: 0.945,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-lunch-4',
        symbolNumber: 4,
        party: '든든한국밥당',
        title: '뜨끈한 사골 국밥 정식',
        subtitle: '진한 사골 육수 + 푸짐한 고기 + 깍두기',
        badgeColor: 'amber',
        accentBg: '#D97706',
        description: '진한 사골 육수 + 푸짐한 고기 + 깍두기',
        votes: 0,
        imageCrop: {
          src: LUNCH_MENUS_GRID_SRC,
          col: 1,
          row: 1,
          cols: 2,
          rows: 2,
          cropTop: 0.518,
          cropBottom: 0.945,
          insetX: 0.018,
        },
      },
    ],
  },
  {
    id: 'poll-dinner',
    title: '연말 팀 회식 메뉴 대격돌',
    description: '한 해 동안 고생한 팀원들의 사기 충전을 위한 최적의 메뉴를 선택합니다.',
    category: 'public',
    maxVoters: 100,
    createdAt: '2026-11-07',
    isOfficial: true,
    isPermanent: false,
    expiresAt: OFFICIAL_DINNER_DEADLINE,
    resultVisibility: 'realtime',
    candidates: [
      {
        id: 'poll-dinner-1',
        symbolNumber: 1,
        party: '육식동행당',
        title: '지글지글 숙성 삼겹살 & 목살',
        subtitle: '특제 멜젓 + 된장찌개 + 볶음밥 마무리',
        badgeColor: 'rose',
        accentBg: '#f43f5e',
        description: '회식의 불패 신화! 고소한 돼지 기름과 갓 구운 김치의 환상적인 조화',
        votes: 0,
        imageCrop: {
          src: DINNER_MENUS_GRID_SRC,
          col: 0,
          row: 0,
          cols: 2,
          rows: 2,
          cropTop: 0.018,
          cropBottom: 0.482,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-dinner-2',
        symbolNumber: 2,
        party: '치맥연합당',
        title: '황금 올리브 치킨 & 수제맥주',
        subtitle: '다양한 시즈닝과 시원한 생맥주 파티',
        badgeColor: 'amber',
        accentBg: '#f59e0b',
        description: '캐주얼하고 활기찬 분위기! 부담 없이 즐기는 겉바속촉 치킨의 향연',
        votes: 0,
        imageCrop: {
          src: DINNER_MENUS_GRID_SRC,
          col: 1,
          row: 0,
          cols: 2,
          rows: 2,
          cropTop: 0.018,
          cropBottom: 0.482,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-dinner-3',
        symbolNumber: 3,
        party: '바다의맛당',
        title: '신선 제철 모듬회 & 매운탕',
        subtitle: '방어/광어/참돔 + 얼큰한 서더리탕',
        badgeColor: 'blue',
        accentBg: '#0284c7',
        description: '깔끔하고 고급스러운 한 상! 싱싱한 제철 활어회로 속 편하고 품격 있는 회식',
        votes: 0,
        imageCrop: {
          src: DINNER_MENUS_GRID_SRC,
          col: 0,
          row: 1,
          cols: 2,
          rows: 2,
          cropTop: 0.518,
          cropBottom: 0.945,
          insetX: 0.018,
        },
      },
      {
        id: 'poll-dinner-4',
        symbolNumber: 4,
        party: '분위기만점당',
        title: '프리미엄 스테이크 & 레드와인',
        subtitle: '육즙 가득 안심·등심 스테이크 + 와인 페어링',
        badgeColor: 'purple',
        accentBg: '#9333EA',
        description: '육즙 가득 안심·등심 스테이크 + 와인 페어링',
        votes: 0,
        imageCrop: {
          src: DINNER_MENUS_GRID_SRC,
          col: 1,
          row: 1,
          cols: 2,
          rows: 2,
          cropTop: 0.518,
          cropBottom: 0.945,
          insetX: 0.018,
        },
      },
    ],
  },
];

export function formatDbOptionSubtitle(
  party?: string | null,
  subtitle?: string | null,
  symbolNumber: number = 1
): string {
  const p = (party || `기호 ${symbolNumber}번`).trim();
  const s = (subtitle || '').trim();
  if (!s || s === p) return p;
  if (s.startsWith(`${p} | `)) return s;
  return `${p} | ${s}`;
}

export function parseOptionPartyAndSubtitle(
  rawParty: unknown,
  rawSubtitle: unknown,
  symbolNumber: number = 1
): { party: string; subtitle: string } {
  const sRaw = typeof rawSubtitle === 'string' ? rawSubtitle.trim() : '';
  const pRaw = typeof rawParty === 'string' ? rawParty.trim() : '';

  if (sRaw.includes(' | ')) {
    const sepIdx = sRaw.indexOf(' | ');
    const left = sRaw.slice(0, sepIdx).trim();
    const right = sRaw.slice(sepIdx + 3).trim();
    return {
      party: pRaw || left || `기호 ${symbolNumber}번`,
      subtitle: right,
    };
  }

  if (pRaw) {
    return {
      party: pRaw,
      subtitle: sRaw === pRaw ? '' : sRaw,
    };
  }

  return {
    party: `기호 ${symbolNumber}번`,
    subtitle: sRaw,
  };
}

export function mergeOfficialPresetCandidates(
  presetPoll: PollStation,
  dbRows: Array<Record<string, any>>
): Candidate[] {
  const localOverrides = getOfficialPollOverridesMap();
  const localOverridePoll = localOverrides[presetPoll.id];
  const presetCandById = new Map(presetPoll.candidates.map((c) => [c.id, c]));
  const localCandById = new Map(
    (localOverridePoll?.candidates || []).map((c) => [c.id, c])
  );

  // DB-first: when DB has option rows for this official poll, trust DB rows (sorted by symbol_number)
  // so operator-edited titles, descriptions, added/removed candidates, and uploaded/deleted photos persist!
  if (Array.isArray(dbRows) && dbRows.length > 0) {
    const sortedRows = [...dbRows].sort((a, b) => {
      const sa = Number(a.symbol_number ?? a.sort_order ?? a.symbolNumber) || 999;
      const sb = Number(b.symbol_number ?? b.sort_order ?? b.symbolNumber) || 999;
      return sa - sb;
    });

    return sortedRows.map((row, idx) => {
      const optId = String(row.id);
      const presetCand = presetCandById.get(optId);
      const localCand = localCandById.get(optId);
      const symbolNumber =
        Number(row.symbol_number ?? row.sort_order ?? row.symbolNumber) ||
        presetCand?.symbolNumber ||
        idx + 1;

      const hasDbPartyOrSubtitle = row.party !== undefined || row.subtitle !== undefined;
      const parsedText = hasDbPartyOrSubtitle
        ? parseOptionPartyAndSubtitle(row.party, row.subtitle, symbolNumber)
        : {
            party: localCand?.party || presetCand?.party || `기호 ${symbolNumber}번`,
            subtitle:
              localCand?.subtitle ||
              presetCand?.subtitle ||
              presetCand?.description ||
              '',
          };

      const rawImg =
        typeof row.image_url === 'string'
          ? row.image_url.trim()
          : typeof row.imageUrl === 'string'
          ? row.imageUrl.trim()
          : '';

      const wasDeleted =
        isDeletedImageSentinel(rawImg) || isLocalCandidatePosterDeleted(optId);
      const resolvedImageUrl = wasDeleted
        ? undefined
        : sanitizeCandidateImageUrl(rawImg) ||
          getLocalCandidatePoster(optId) ||
          sanitizeCandidateImageUrl(localCand?.imageUrl);

      // Only fall back to preset imageCrop when the candidate photo has NOT been replaced or deleted
      const resolvedImageCrop =
        !wasDeleted && !resolvedImageUrl ? presetCand?.imageCrop : undefined;

      const resolvedTitle =
        (typeof row.title === 'string' && row.title.trim()) ||
        localCand?.title ||
        presetCand?.title ||
        `후보 ${symbolNumber}`;

      const resolvedSubtitle = parsedText.subtitle;

      return {
        id: optId,
        symbolNumber,
        party: parsedText.party,
        title: resolvedTitle,
        subtitle: resolvedSubtitle,
        description:
          (typeof row.description === 'string' && row.description.trim()) ||
          resolvedSubtitle ||
          presetCand?.description ||
          '',
        badgeColor:
          row.badge_color ||
          row.badgeColor ||
          localCand?.badgeColor ||
          presetCand?.badgeColor ||
          'blue',
        accentBg:
          row.accent_bg ||
          row.accentBg ||
          localCand?.accentBg ||
          presetCand?.accentBg ||
          '#0284C7',
        votes:
          Number(row.vote_count !== undefined ? row.vote_count : row.votes) || 0,
        imageUrl: resolvedImageUrl,
        imageCrop: resolvedImageCrop,
      };
    });
  }

  // Fallback when DB has no option rows yet (offline / pre-seed): apply local official override if present
  const baseList =
    localOverridePoll && Array.isArray(localOverridePoll.candidates) && localOverridePoll.candidates.length > 0
      ? localOverridePoll.candidates
      : presetPoll.candidates;

  return baseList.map((c, idx) => {
    const presetCand = presetCandById.get(c.id);
    const wasDeleted =
      isDeletedImageSentinel(c.imageUrl) || isLocalCandidatePosterDeleted(c.id);
    const resolvedImageUrl = wasDeleted
      ? undefined
      : sanitizeCandidateImageUrl(c.imageUrl) || getLocalCandidatePoster(c.id);
    const resolvedImageCrop =
      !wasDeleted && !resolvedImageUrl ? c.imageCrop || presetCand?.imageCrop : undefined;

    return {
      ...c,
      symbolNumber: c.symbolNumber || idx + 1,
      votes: Number(c.votes) || 0,
      imageUrl: resolvedImageUrl,
      imageCrop: resolvedImageCrop,
    };
  });
}

const STORAGE_KEY_POLLS = 'vps_all_polling_stations_v3';
const STORAGE_KEY_OFFICIAL_OVERRIDES = 'vps_official_poll_overrides_v1';
const STORAGE_KEY_TALLIES_PREFIX = 'vps_tally_v3_';
const STORAGE_KEY_CHANNELS_PREFIX = 'vps_channels_v3_';
const STORAGE_KEY_CLOSED_OVERRIDES = 'vps_closed_polls_v1';

export interface OfficialPollLocalOverride {
  id: string;
  title?: string;
  description?: string;
  theme?: PollTheme;
  category?: 'public' | 'private' | 'custom';
  accessCode?: string;
  maxVoters?: number;
  isPermanent?: boolean;
  expiresAt?: number | null;
  durationHours?: number;
  resultVisibility?: ResultVisibility;
  candidates?: Candidate[];
}

export function getOfficialPollOverridesMap(): Record<string, OfficialPollLocalOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OFFICIAL_OVERRIDES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, OfficialPollLocalOverride>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveOfficialPollLocalOverride(poll: PollStation): void {
  if (typeof window === 'undefined' || !poll?.id) return;
  try {
    const { theme, cleanDescription } = parsePollThemeAndDescription(
      poll.description,
      poll.theme,
      poll.id
    );
    const permanent = isPollPermanent(poll);
    const map = getOfficialPollOverridesMap();
    map[poll.id] = {
      id: poll.id,
      title: poll.title,
      description: cleanDescription,
      theme,
      category: poll.category,
      accessCode: poll.category === 'private' ? poll.accessCode : undefined,
      maxVoters: poll.maxVoters,
      isPermanent: permanent,
      expiresAt: permanent ? null : poll.expiresAt ?? null,
      durationHours: poll.durationHours,
      resultVisibility: poll.resultVisibility,
      candidates: poll.candidates,
    };
    localStorage.setItem(STORAGE_KEY_OFFICIAL_OVERRIDES, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function resetLocalPollTallyAndChannelCaches(pollId: string): void {
  if (typeof window === 'undefined' || !pollId) return;
  try {
    localStorage.removeItem(STORAGE_KEY_TALLIES_PREFIX + pollId);
    localStorage.removeItem(STORAGE_KEY_CHANNELS_PREFIX + pollId);
    localStorage.removeItem('vps_user_voted_' + pollId);
    localStorage.removeItem('vps_last_option_' + pollId);
    localStorage.removeItem('vps_revote_uuids_' + pollId);
  } catch {
    // ignore
  }
}

export function getClosedPollOverrides(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CLOSED_OVERRIDES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export function setClosedPollOverride(pollId: string, closedAt: number): void {
  try {
    const overrides = getClosedPollOverrides();
    overrides[pollId] = closedAt;
    localStorage.setItem(STORAGE_KEY_CLOSED_OVERRIDES, JSON.stringify(overrides));

    const raw = localStorage.getItem(STORAGE_KEY_POLLS);
    if (raw) {
      const parsed = JSON.parse(raw) as PollStation[];
      const updated = parsed.map((p) =>
        p.id === pollId ? { ...p, isPermanent: false, expiresAt: closedAt } : p
      );
      localStorage.setItem(STORAGE_KEY_POLLS, JSON.stringify(updated));
    }
  } catch {
    // ignore
  }
}

export function clearClosedPollOverride(pollId: string): void {
  if (typeof window === 'undefined' || !pollId) return;
  try {
    const overrides = getClosedPollOverrides();
    if (pollId in overrides) {
      delete overrides[pollId];
      localStorage.setItem(STORAGE_KEY_CLOSED_OVERRIDES, JSON.stringify(overrides));
    }
  } catch {
    // ignore
  }
}

export interface PollWinnerSummary {
  hasVotes: boolean;
  isTie: boolean;
  winners: Candidate[];
  maxVotes: number;
  totalVotes: number;
  percent: number;
  summaryText: string;
}

export function getPollWinnerSummary(candidates: Candidate[]): PollWinnerSummary {
  const totalVotes = candidates.reduce((s, c) => s + (Number(c.votes) || 0), 0);
  if (totalVotes <= 0 || candidates.length === 0) {
    return {
      hasVotes: false,
      isTie: false,
      winners: [],
      maxVotes: 0,
      totalVotes: 0,
      percent: 0,
      summaryText: '투표 없음 (0표)',
    };
  }

  const maxVotes = Math.max(...candidates.map((c) => Number(c.votes) || 0));
  const winners = candidates.filter((c) => (Number(c.votes) || 0) === maxVotes);
  const percent = Math.round((maxVotes / totalVotes) * 100);
  const isTie = winners.length > 1;
  const winnerNames = winners.map((w) => w.title).join(', ');

  return {
    hasVotes: true,
    isTie,
    winners,
    maxVotes,
    totalVotes,
    percent,
    summaryText: isTie
      ? `공동 1위: ${winnerNames} (${maxVotes}표 · ${percent}%)`
      : `1위: ${winnerNames} (${maxVotes}표 · ${percent}%)`,
  };
}

export function isPollPermanent(
  poll?: Pick<PollStation, 'id' | 'isPermanent' | 'expiresAt'> | null
): boolean {
  if (!poll) return false;
  if (typeof poll.expiresAt === 'number' && Number.isFinite(poll.expiresAt) && poll.expiresAt > 0) {
    return false;
  }
  if (typeof poll.isPermanent === 'boolean') {
    return poll.isPermanent;
  }
  return poll.id === 'poll-lunch';
}

export function computeOfficialStationNumber(
  totalVotes: number,
  onlineCount: number = 0
): number {
  const safeVotes = Math.max(0, Math.floor(Number(totalVotes) || 0));
  const safeOnline = Math.max(0, Math.floor(Number(onlineCount) || 0));
  return Math.max(Math.floor(safeVotes / 100) + 1, Math.floor(safeOnline / 100) + 1);
}

export function formatClosedDateTimeKorean(timestamp?: number | null): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '마감 완료';
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}년 ${m}월 ${day}일 ${hh}:${mm} 마감`;
}

export function formatClosedDateTimeDot(timestamp?: number | null): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '마감 확정';
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}.${m}.${day} ${hh}:${mm} 마감 확정`;
}

export function formatScheduledDeadlineKorean(timestamp?: number | null): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '기한 제한 없음';
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}년 ${m}월 ${day}일 ${hh}:${mm} 마감`;
}

// Format human-readable remaining time
export function formatRemainingTime(expiresAt?: number, isPermanent?: boolean): string {
  if (isPermanent || !expiresAt) return '상시 운영 (기한 제한 없음)';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return formatClosedDateTimeKorean(expiresAt);

  const totalSecs = Math.floor(diff / 1000);
  const days = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;

  if (days > 0) {
    return `${days}일 ${hours}시간 남음`;
  }
  if (hours > 0) {
    return `${hours}시간 ${mins}분 남음`;
  }
  if (mins > 0) {
    return `${mins}분 ${secs}초 남음`;
  }
  return `${secs}초 남음`;
}

// Check if a poll is expired (permanent polls never expire)
export function isPollExpired(poll: PollStation): boolean {
  if (isPollPermanent(poll)) return false;
  if (!poll.expiresAt) return false;
  return Date.now() >= poll.expiresAt;
}

export function getAllPolls(): PollStation[] {
  const closedOverrides = getClosedPollOverrides();
  const officialOverrides = getOfficialPollOverridesMap();
  const presetsWithOverrides = PRESET_POLLS.map((p) => {
    const ov = officialOverrides[p.id];
    const resolvedTheme = normalizePollTheme(ov?.theme ?? p.theme, p.id);
    const resolvedPermanent =
      typeof ov?.isPermanent === 'boolean'
        ? ov.isPermanent
        : ov?.expiresAt !== undefined
        ? ov.expiresAt === null
        : isPollPermanent(p);
    const resolvedExpiresAt = resolvedPermanent
      ? undefined
      : typeof ov?.expiresAt === 'number' && Number.isFinite(ov.expiresAt)
      ? ov.expiresAt
      : p.expiresAt;

    const basePreset: PollStation = {
      ...p,
      title: ov?.title && ov.title.trim() ? ov.title.trim() : p.title,
      description: ov?.description !== undefined ? ov.description : p.description,
      theme: resolvedTheme,
      category: ov?.category || p.category || 'public',
      accessCode: ov?.category === 'private' ? ov.accessCode : undefined,
      maxVoters: ov?.maxVoters ?? p.maxVoters ?? 100,
      isPermanent: resolvedPermanent,
      expiresAt: resolvedExpiresAt,
      durationHours: ov?.durationHours ?? p.durationHours,
      resultVisibility: ov?.resultVisibility ?? p.resultVisibility ?? 'realtime',
      candidates: mergeOfficialPresetCandidates(p, []),
    };
    return isPollPermanent(basePreset)
      ? { ...basePreset, isPermanent: true, expiresAt: undefined }
      : closedOverrides[basePreset.id]
      ? { ...basePreset, isPermanent: false, expiresAt: closedOverrides[basePreset.id] }
      : basePreset;
  });

  const featuredDeleted = isFeaturedCinemaPollDeletedLocally();

  try {
    // Clean up any stale localStorage tally/channel records for removed official polls
    REMOVED_OFFICIAL_POLL_IDS.forEach((removedId) => {
      localStorage.removeItem(STORAGE_KEY_TALLIES_PREFIX + removedId);
      localStorage.removeItem(STORAGE_KEY_CHANNELS_PREFIX + removedId);
    });

    const raw = localStorage.getItem(STORAGE_KEY_POLLS);
    if (raw) {
      const parsed = JSON.parse(raw) as PollStation[];
      const hasRemovedEntry = parsed.some((p) => isRemovedOfficialPoll(p));
      const cleanedParsed = parsed.filter((p) => !isRemovedOfficialPoll(p));
      if (hasRemovedEntry) {
        localStorage.setItem(STORAGE_KEY_POLLS, JSON.stringify(cleanedParsed));
      }
      // Preserve ALL custom polls including expired ones so results remain inspectable in Lobby
      const customPolls = cleanedParsed
        .filter((p) => p.isCustom)
        .map((p) => {
          const { theme, cleanDescription } = parsePollThemeAndDescription(
            p.description,
            p.theme,
            p.id
          );
          const baseCustom: PollStation = {
            ...p,
            theme,
            description: cleanDescription,
            candidates: (p.candidates || []).map((c) => {
              const wasDeleted =
                isDeletedImageSentinel(c.imageUrl) || isLocalCandidatePosterDeleted(c.id);
              return {
                ...c,
                imageUrl: wasDeleted
                  ? undefined
                  : sanitizeCandidateImageUrl(c.imageUrl) || getLocalCandidatePoster(c.id),
                imageCrop: wasDeleted ? undefined : c.imageCrop,
              };
            }),
            ...(closedOverrides[p.id] ? { expiresAt: closedOverrides[p.id] } : {}),
          };
          return hydrateFeaturedCinemaPollDefaults(baseCustom);
        });

      const hasFeaturedInCustom = customPolls.some((p) => p.id === FEATURED_CINEMA_POLL_ID);
      const featuredFallback =
        !hasFeaturedInCustom && !featuredDeleted
          ? [
              hydrateFeaturedCinemaPollDefaults({
                ...buildDefaultFeaturedCinemaPoll(),
                ...(closedOverrides[FEATURED_CINEMA_POLL_ID]
                  ? { expiresAt: closedOverrides[FEATURED_CINEMA_POLL_ID] }
                  : {}),
              }),
            ]
          : [];

      return prioritizeFeaturedCinemaPollFirst([
        ...featuredFallback,
        ...presetsWithOverrides,
        ...customPolls,
      ]);
    }
  } catch {
    // ignore
  }

  if (!featuredDeleted) {
    const defaultFeatured = hydrateFeaturedCinemaPollDefaults({
      ...buildDefaultFeaturedCinemaPoll(),
      ...(closedOverrides[FEATURED_CINEMA_POLL_ID]
        ? { expiresAt: closedOverrides[FEATURED_CINEMA_POLL_ID] }
        : {}),
    });
    return [defaultFeatured, ...presetsWithOverrides];
  }

  return presetsWithOverrides;
}

export function savePoll(
  poll: PollStation,
  posterMeta?: Array<{ id: string; imageUrl?: string; photoDeleted?: boolean }>
): void {
  const { theme, cleanDescription } = parsePollThemeAndDescription(
    poll.description,
    poll.theme,
    poll.id
  );
  const normalizedPoll: PollStation = {
    ...poll,
    theme,
    description: cleanDescription,
    candidates: (poll.candidates || []).map((c) => ({
      ...c,
      imageUrl: isDeletedImageSentinel(c.imageUrl)
        ? undefined
        : sanitizeCandidateImageUrl(c.imageUrl),
    })),
  };
  if (normalizedPoll.id === FEATURED_CINEMA_POLL_ID) {
    try {
      localStorage.removeItem(STORAGE_KEY_DELETED_FEATURED_CINEMA);
    } catch {
      // ignore
    }
  }
  saveLocalCandidatePostersForPoll(posterMeta || poll.candidates || []);

  if (normalizedPoll.isOfficial || PRESET_POLLS.some((p) => p.id === normalizedPoll.id)) {
    saveOfficialPollLocalOverride(normalizedPoll);
    return;
  }

  const current = getAllPolls();
  const existingIdx = current.findIndex((p) => p.id === normalizedPoll.id);
  let updated: PollStation[];
  if (existingIdx >= 0) {
    updated = [...current];
    updated[existingIdx] = normalizedPoll;
  } else {
    updated = [...current, normalizedPoll];
  }

  const customOnly = updated.filter((p) => p.isCustom && !p.isOfficial);
  try {
    localStorage.setItem(STORAGE_KEY_POLLS, JSON.stringify(customOnly));
  } catch {
    // ignore
  }
}

export function deletePoll(pollId: string): void {
  try {
    if (pollId === FEATURED_CINEMA_POLL_ID) {
      localStorage.setItem(STORAGE_KEY_DELETED_FEATURED_CINEMA, 'true');
    }
    const raw = localStorage.getItem(STORAGE_KEY_POLLS);
    if (raw) {
      const parsed = JSON.parse(raw) as PollStation[];
      const filtered = parsed.filter((p) => p.id !== pollId);
      localStorage.setItem(STORAGE_KEY_POLLS, JSON.stringify(filtered));
    }
    localStorage.removeItem(STORAGE_KEY_TALLIES_PREFIX + pollId);
    localStorage.removeItem(STORAGE_KEY_CHANNELS_PREFIX + pollId);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Official Polls: 100-voter Channel System ("온라인 갓바위" 방식 자동 증설)
// ---------------------------------------------------------------------------

export function getOfficialChannels(pollId: string, candidates: Candidate[]): PollChannelData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CHANNELS_PREFIX + pollId);
    if (raw) {
      const parsed = JSON.parse(raw) as PollChannelData[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  // Initial channel 1 with 0 votes
  const initialVotes: Record<string, number> = {};
  candidates.forEach((c) => {
    initialVotes[c.id] = 0;
  });

  return [
    {
      channelIndex: 1,
      votes: initialVotes,
      totalVotes: 0,
    },
  ];
}

export function saveOfficialChannels(pollId: string, channels: PollChannelData[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_CHANNELS_PREFIX + pollId, JSON.stringify(channels));
  } catch {
    // ignore
  }
}

export function getActiveOfficialChannel(
  pollId: string,
  candidates: Candidate[]
): {
  activeChannelIndex: number;
  channelVotes: number;
  totalCumulativeVotes: number;
  channelData: PollChannelData;
  allChannels: PollChannelData[];
  cumulativeCandidates: Candidate[];
} {
  const channels = getOfficialChannels(pollId, candidates);

  // Find the first channel that has < 100 votes
  let activeChannel = channels.find((ch) => ch.totalVotes < 100);

  if (!activeChannel) {
    // All existing channels are full! Automatically spawn next channel
    const nextIndex = channels.length + 1;
    const initialVotes: Record<string, number> = {};
    candidates.forEach((c) => {
      initialVotes[c.id] = 0;
    });

    activeChannel = {
      channelIndex: nextIndex,
      votes: initialVotes,
      totalVotes: 0,
    };
    channels.push(activeChannel);
    saveOfficialChannels(pollId, channels);
  }

  // Calculate cumulative votes across all channels
  const cumulativeMap: Record<string, number> = {};
  candidates.forEach((c) => {
    cumulativeMap[c.id] = 0;
  });

  let totalCumulativeVotes = 0;
  channels.forEach((ch) => {
    Object.entries(ch.votes).forEach(([cId, count]) => {
      cumulativeMap[cId] = (cumulativeMap[cId] || 0) + count;
      totalCumulativeVotes += count;
    });
  });

  const cumulativeCandidates = candidates.map((c) => ({
    ...c,
    votes: cumulativeMap[c.id] || 0,
  }));

  return {
    activeChannelIndex: activeChannel.channelIndex,
    channelVotes: activeChannel.totalVotes,
    totalCumulativeVotes,
    channelData: activeChannel,
    allChannels: channels,
    cumulativeCandidates,
  };
}

export function recordOfficialVote(
  pollId: string,
  candidateId: string,
  candidates: Candidate[]
): {
  activeChannelIndex: number;
  activeChannelVotes: number;
  totalCumulativeVotes: number;
  cumulativeCandidates: Candidate[];
  allChannels: PollChannelData[];
} {
  const channels = getOfficialChannels(pollId, candidates);

  // Find the first channel with < 100 votes
  let activeIndex = channels.findIndex((ch) => ch.totalVotes < 100);
  if (activeIndex < 0) {
    // Create new channel
    const newCh: PollChannelData = {
      channelIndex: channels.length + 1,
      votes: {},
      totalVotes: 0,
    };
    candidates.forEach((c) => {
      newCh.votes[c.id] = 0;
    });
    channels.push(newCh);
    activeIndex = channels.length - 1;
  }

  const currentCh = channels[activeIndex];
  currentCh.votes[candidateId] = (currentCh.votes[candidateId] || 0) + 1;
  currentCh.totalVotes = Object.values(currentCh.votes).reduce((s, v) => s + v, 0);

  // If this vote just made the channel reach 100, prepare the next channel right away
  if (currentCh.totalVotes >= 100) {
    const nextIndex = currentCh.channelIndex + 1;
    const initialVotes: Record<string, number> = {};
    candidates.forEach((c) => {
      initialVotes[c.id] = 0;
    });
    channels.push({
      channelIndex: nextIndex,
      votes: initialVotes,
      totalVotes: 0,
    });
  }

  saveOfficialChannels(pollId, channels);

  // Compute updated cumulative tallies
  const cumulativeMap: Record<string, number> = {};
  candidates.forEach((c) => {
    cumulativeMap[c.id] = 0;
  });

  let totalCumulative = 0;
  channels.forEach((ch) => {
    Object.entries(ch.votes).forEach(([cId, count]) => {
      cumulativeMap[cId] = (cumulativeMap[cId] || 0) + count;
      totalCumulative += count;
    });
  });

  const cumulativeCandidates = candidates.map((c) => ({
    ...c,
    votes: cumulativeMap[c.id] || 0,
  }));

  // Find new active channel
  const newActive = channels.find((ch) => ch.totalVotes < 100) || channels[channels.length - 1];

  return {
    activeChannelIndex: newActive.channelIndex,
    activeChannelVotes: newActive.totalVotes,
    totalCumulativeVotes: totalCumulative,
    cumulativeCandidates,
    allChannels: channels,
  };
}

// ---------------------------------------------------------------------------
// Custom Poll Tallies
// ---------------------------------------------------------------------------

export function getPollTallies(poll: PollStation): Candidate[] {
  if (poll.isOfficial) {
    const activeInfo = getActiveOfficialChannel(poll.id, poll.candidates);
    return activeInfo.cumulativeCandidates;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY_TALLIES_PREFIX + poll.id);
    if (raw) {
      const savedVotes = JSON.parse(raw) as Record<string, number>;
      return poll.candidates.map((c) => ({
        ...c,
        votes: savedVotes[c.id] !== undefined ? savedVotes[c.id] : 0,
      }));
    }
  } catch {
    // ignore
  }
  return poll.candidates.map((c) => ({ ...c, votes: 0 }));
}

export function recordPollVote(
  pollId: string,
  candidateId: string,
  currentCandidates: Candidate[]
): Candidate[] {
  const updated = currentCandidates.map((c) => (c.id === candidateId ? { ...c, votes: c.votes + 1 } : c));
  const tallyMap: Record<string, number> = {};
  updated.forEach((c) => {
    tallyMap[c.id] = c.votes;
  });

  try {
    localStorage.setItem(STORAGE_KEY_TALLIES_PREFIX + pollId, JSON.stringify(tallyMap));
  } catch {
    // ignore
  }

  return updated;
}

// ---------------------------------------------------------------------------
// Supabase Async Realtime & Duplicate Prevention Functions
// ---------------------------------------------------------------------------

const STORAGE_KEY_VOTED_PREFIX = 'vps_user_voted_';
const STORAGE_KEY_GUESTBOOK_PREFIX = 'vps_guestbook_';

/**
 * Check if the current browser/device has already cast a vote for this poll
 */
export async function checkHasVoted(pollId: string): Promise<boolean> {
  // 1. Check local storage cache first
  try {
    if (localStorage.getItem(STORAGE_KEY_VOTED_PREFIX + pollId) === 'true') {
      return true;
    }
  } catch {
    // ignore
  }

  // 2. Query Supabase votes table if configured (using voter_id = auth.uid())
  if (isSupabaseConfigured && supabase) {
    try {
      const userId = await ensureAnonymousAuth();
      if (!userId) return false;

      const { data, error } = await supabase
        .from('votes')
        .select('id')
        .eq('poll_id', pollId)
        .eq('voter_id', userId)
        .limit(1);

      if (!error && data && data.length > 0) {
        try {
          localStorage.setItem(STORAGE_KEY_VOTED_PREFIX + pollId, 'true');
        } catch {
          // ignore
        }
        return true;
      }
    } catch (err) {
      console.warn('[Supabase checkHasVoted error, fallback to local]', err);
    }
  }

  return false;
}

/**
 * Record a vote with duplicate prevention, official channel expansion, and Supabase sync
 */
export async function recordVoteAsync(
  pollId: string,
  candidateId: string,
  currentCandidates: Candidate[],
  isOfficial: boolean
): Promise<{
  success: boolean;
  alreadyVoted?: boolean;
  updatedCandidates: Candidate[];
  officialState?: {
    activeChannelIndex: number;
    channelVotes: number;
    totalCumulativeVotes: number;
    allChannels: PollChannelData[];
  };
}> {
  // Check duplicate vote
  const already = await checkHasVoted(pollId);
  if (already) {
    return {
      success: false,
      alreadyVoted: true,
      updatedCandidates: currentCandidates,
    };
  }

  // Mark in local storage immediately
  try {
    localStorage.setItem(STORAGE_KEY_VOTED_PREFIX + pollId, 'true');
  } catch {
    // ignore
  }

  // 1. Process in local data layer
  let updatedCandidates: Candidate[] = [];
  let officialState: {
    activeChannelIndex: number;
    channelVotes: number;
    totalCumulativeVotes: number;
    allChannels: PollChannelData[];
  } | undefined;

  if (isOfficial) {
    const res = recordOfficialVote(pollId, candidateId, currentCandidates);
    updatedCandidates = res.cumulativeCandidates;
    officialState = {
      activeChannelIndex: res.activeChannelIndex,
      channelVotes: res.activeChannelVotes,
      totalCumulativeVotes: res.totalCumulativeVotes,
      allChannels: res.allChannels,
    };
  } else {
    updatedCandidates = recordPollVote(pollId, candidateId, currentCandidates);
  }

  // 2. Persist to Supabase if configured (using voter_id = auth.uid())
  if (isSupabaseConfigured && supabase) {
    try {
      const userId = await ensureAnonymousAuth();
      if (userId) {
        await supabase.from('votes').insert([
          {
            poll_id: pollId,
            option_id: candidateId,
            voter_id: userId,
          },
        ]);

        const targetCandidate = updatedCandidates.find((c) => c.id === candidateId);
        if (targetCandidate) {
          await supabase
            .from('poll_options')
            .update({ vote_count: targetCandidate.votes })
            .eq('poll_id', pollId)
            .eq('id', candidateId);
        }
      }
    } catch (err) {
      console.warn('[Supabase recordVoteAsync error, local state retained]', err);
    }
  }

  return {
    success: true,
    alreadyVoted: false,
    updatedCandidates,
    officialState,
  };
}

/**
 * Async fetch polls merging Supabase and local/presets
 */
export async function fetchPollsAsync(): Promise<PollStation[]> {
  const localPolls = getAllPolls();

  if (!isSupabaseConfigured || !supabase) {
    return localPolls;
  }

  try {
    let pollsData: any[] | null = null;
    let pollsError: any = null;

    const visRes = await supabase
      .from('polls')
      .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at, result_visibility')
      .order('created_at', { ascending: false });

    if (
      visRes.error &&
      (visRes.error.code === '42703' ||
        visRes.error.code === 'PGRST204' ||
        (visRes.error.message || '').includes('result_visibility'))
    ) {
      const baseRes = await supabase
        .from('polls')
        .select('id, title, description, category, max_voters, duration_hours, expires_at, created_at')
        .order('created_at', { ascending: false });
      pollsData = baseRes.data;
      pollsError = baseRes.error;
    } else {
      pollsData = visRes.data;
      pollsError = visRes.error;
    }

    if (pollsError || !pollsData || pollsData.length === 0) {
      return localPolls;
    }

    const { data: optionsData } = await supabase.from('poll_options').select('*');

    const rawOptionsMap: Record<string, any[]> = {};
    const optionsMap: Record<string, Candidate[]> = {};
    if (optionsData) {
      optionsData.forEach((opt: any) => {
        if (!rawOptionsMap[opt.poll_id]) {
          rawOptionsMap[opt.poll_id] = [];
        }
        rawOptionsMap[opt.poll_id].push(opt);

        if (!optionsMap[opt.poll_id]) {
          optionsMap[opt.poll_id] = [];
        }
        const symbolNumber = Number(opt.symbol_number ?? opt.sort_order) || 1;
        const { party, subtitle } = parseOptionPartyAndSubtitle(
          opt.party,
          opt.subtitle,
          symbolNumber
        );
        optionsMap[opt.poll_id].push({
          id: opt.id,
          symbolNumber,
          party,
          title: opt.title,
          subtitle,
          badgeColor: opt.badge_color || 'blue',
          accentBg: opt.accent_bg || '#3b82f6',
          description: opt.description || subtitle || '',
          votes: Number(opt.vote_count) || 0,
          imageUrl:
            typeof opt.image_url === 'string' && opt.image_url.trim()
              ? opt.image_url.trim()
              : typeof opt.imageUrl === 'string' && opt.imageUrl.trim()
              ? opt.imageUrl.trim()
              : undefined,
        });
      });
    }

    const presetById = new Map(PRESET_POLLS.map((p) => [p.id, p]));
    const localById = new Map(localPolls.map((p) => [p.id, p]));

    const remotePolls: PollStation[] = pollsData
      .filter((row: any) => !isRemovedOfficialPoll({ id: String(row?.id || ''), title: row?.title }))
      .map((row: any) => {
      const rowId = String(row.id);
      const presetMatch = presetById.get(rowId);
      const localMatch = localById.get(rowId);

      if (presetMatch) {
        const mergedOfficialCandidates = mergeOfficialPresetCandidates(
          presetMatch,
          rawOptionsMap[rowId] || []
        );
        const { theme: officialTheme, cleanDescription: officialDesc } =
          parsePollThemeAndDescription(
            typeof row.description === 'string' ? row.description : presetMatch.description,
            localMatch?.theme ?? presetMatch.theme,
            rowId
          );
        return {
          ...presetMatch,
          title:
            (typeof row.title === 'string' && row.title.trim()) ||
            localMatch?.title ||
            presetMatch.title,
          description: officialDesc,
          theme: officialTheme,
          expiresAt: isPollPermanent(presetMatch)
            ? undefined
            : row.expires_at
            ? new Date(row.expires_at).getTime()
            : presetMatch.expiresAt,
          resultVisibility: 'realtime',
          candidates: mergedOfficialCandidates,
        };
      }

      const candidates = (optionsMap[row.id] || []).sort(
        (a, b) => a.symbolNumber - b.symbolNumber
      );
      const isOfficial = row.category === 'official';
      const { theme, cleanDescription } = parsePollThemeAndDescription(
        row.description,
        row.theme ?? localMatch?.theme,
        rowId
      );
      return {
        id: row.id,
        title: row.title,
        description: cleanDescription,
        theme,
        category: row.category || 'public',
        maxVoters: Number(row.max_voters) || 100,
        createdAt: row.created_at ? row.created_at.split('T')[0] : '2026-11-08',
        isOfficial,
        isCustom: !isOfficial,
        durationHours: Number(row.duration_hours) || 24,
        expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : undefined,
        resultVisibility: normalizeResultVisibility(
          row.result_visibility ?? localMatch?.resultVisibility
        ),
        candidates: candidates.length > 0 ? candidates : localMatch?.candidates || [],
      };
    });

    // Merge: ensure preset polls are present
    const remoteIds = new Set(remotePolls.map((p) => p.id));
    const merged = [...remotePolls];
    PRESET_POLLS.forEach((preset) => {
      if (!remoteIds.has(preset.id)) {
        const localOfficial = localById.get(preset.id);
        merged.push({
          ...preset,
          title: localOfficial?.title || preset.title,
          description: localOfficial?.description ?? preset.description,
          theme: normalizePollTheme(localOfficial?.theme ?? preset.theme, preset.id),
          candidates: mergeOfficialPresetCandidates(preset, rawOptionsMap[preset.id] || []),
        });
      }
    });

    return merged.filter((p) => !isRemovedOfficialPoll(p));
  } catch (err) {
    console.warn('[Supabase fetchPollsAsync error, fallback to local]', err);
    return localPolls;
  }
}

/**
 * Save poll (create or edit) to local storage and Supabase, syncing theme, deadline, private accessCode, and candidate posters
 */
export async function savePollAsync(poll: PollStation): Promise<void> {
  // Always save locally first (also updates local candidate poster cache)
  savePoll(poll);

  if (isSupabaseConfigured && supabase && poll.isCustom) {
    try {
      const encodedDescription = encodePollDescriptionWithTheme(poll.description, poll.theme);
      const resolvedVisibility = normalizeResultVisibility(poll.resultVisibility);
      const resolvedAccessCode =
        poll.category === 'private' && poll.accessCode ? poll.accessCode.trim() : null;

      const baseUpdateFields: Record<string, any> = {
        title: poll.title,
        description: encodedDescription,
        category: poll.category,
        max_voters: poll.maxVoters,
        duration_hours: Math.max(1, Math.round(poll.durationHours || 24)),
        expires_at: poll.expiresAt ? new Date(poll.expiresAt).toISOString() : null,
      };

      const fullUpsertRow: Record<string, any> = {
        id: poll.id,
        ...baseUpdateFields,
        result_visibility: resolvedVisibility,
        access_code: resolvedAccessCode,
        ...(poll.adminPin ? { admin_pin: poll.adminPin } : {}),
        created_at: new Date().toISOString(),
      };

      // Check if poll row already exists so we preserve original created_at/owner_id on edits
      const { data: existingRow } = await supabase
        .from('polls')
        .select('id')
        .eq('id', poll.id)
        .maybeSingle();

      const isMissingCol = (err: any) =>
        Boolean(
          err &&
            (err.code === '42703' ||
              err.code === 'PGRST204' ||
              (err.message || '').includes('result_visibility') ||
              (err.message || '').includes('access_code') ||
              (err.message || '').includes('admin_pin'))
        );

      if (existingRow) {
        let updErr = (
          await supabase
            .from('polls')
            .update({
              ...baseUpdateFields,
              result_visibility: resolvedVisibility,
              access_code: resolvedAccessCode,
              ...(poll.adminPin ? { admin_pin: poll.adminPin } : {}),
            })
            .eq('id', poll.id)
        ).error;

        if (isMissingCol(updErr)) {
          updErr = (
            await supabase
              .from('polls')
              .update({
                ...baseUpdateFields,
                result_visibility: resolvedVisibility,
                access_code: resolvedAccessCode,
              })
              .eq('id', poll.id)
          ).error;
        }
        if (isMissingCol(updErr)) {
          updErr = (
            await supabase
              .from('polls')
              .update({
                ...baseUpdateFields,
                access_code: resolvedAccessCode,
              })
              .eq('id', poll.id)
          ).error;
        }
        if (isMissingCol(updErr)) {
          await supabase.from('polls').update(baseUpdateFields).eq('id', poll.id);
        }
      } else {
        let insErr = (await supabase.from('polls').upsert([fullUpsertRow])).error;
        if (isMissingCol(insErr)) {
          const { admin_pin: _ap, ...noPin } = fullUpsertRow;
          insErr = (await supabase.from('polls').upsert([noPin])).error;
          if (isMissingCol(insErr)) {
            const { result_visibility: _rv, ...noVis } = noPin;
            insErr = (await supabase.from('polls').upsert([noVis])).error;
            if (isMissingCol(insErr)) {
              const { access_code: _ac, ...minimal } = noVis;
              await supabase.from('polls').upsert([minimal]);
            }
          }
        }
      }

      // Remove any deleted candidate rows if candidate count decreased during editing
      const { data: existingOpts } = await supabase
        .from('poll_options')
        .select('id')
        .eq('poll_id', poll.id);
      if (existingOpts && existingOpts.length > 0) {
        const keepIds = new Set(poll.candidates.map((c) => c.id));
        const removedIds = existingOpts
          .map((o: any) => String(o.id))
          .filter((id) => !keepIds.has(id));
        if (removedIds.length > 0) {
          const { error: delOptErr } = await supabase
            .from('poll_options')
            .delete()
            .eq('poll_id', poll.id)
            .in('id', removedIds);
          if (delOptErr) {
            await supabase.from('votes').delete().eq('poll_id', poll.id).in('option_id', removedIds);
            await supabase
              .from('poll_options')
              .delete()
              .eq('poll_id', poll.id)
              .in('id', removedIds);
          }
        }
      }

      // Upsert options preserving party and image_url (explicit null clears removed poster in DB)
      const optionRowsFull = poll.candidates.map((c, idx) => ({
        id: c.id,
        poll_id: poll.id,
        symbol_number: c.symbolNumber || idx + 1,
        sort_order: c.symbolNumber || idx + 1,
        party: c.party || `기호 ${idx + 1}번`,
        title: c.title,
        subtitle: formatDbOptionSubtitle(c.party, c.subtitle || c.description, idx + 1),
        badge_color: c.badgeColor,
        accent_bg: c.accentBg,
        vote_count: c.votes || 0,
        image_url: c.imageUrl || null,
      }));

      let optErr = (await supabase.from('poll_options').upsert(optionRowsFull)).error;
      if (
        optErr &&
        ((optErr.message || '').includes('image_url') ||
          (optErr.message || '').includes('party') ||
          optErr.code === '42703' ||
          optErr.code === 'PGRST204')
      ) {
        const optionRowsNoImage = optionRowsFull.map((row) => {
          const { image_url: _img, ...rest } = row as Record<string, any>;
          return rest;
        });
        optErr = (await supabase.from('poll_options').upsert(optionRowsNoImage)).error;
        if (optErr) {
          const optionRowsMinimal = optionRowsNoImage.map(({ party: _p, ...rest }) => rest);
          await supabase.from('poll_options').upsert(optionRowsMinimal);
        }
      }
    } catch (err) {
      console.warn('[Supabase savePollAsync error, saved to local]', err);
    }
  }
}

/**
 * Delete poll from local storage and Supabase
 */
export async function deletePollAsync(pollId: string): Promise<void> {
  deletePoll(pollId);

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('votes').delete().eq('poll_id', pollId);
      await supabase.from('poll_options').delete().eq('poll_id', pollId);
      await supabase.from('polls').delete().eq('id', pollId);
    } catch (err) {
      console.warn('[Supabase deletePollAsync error]', err);
    }
  }
}

// ---------------------------------------------------------------------------
// Guestbook (유권자 한마디 방명록)
// ---------------------------------------------------------------------------

export async function fetchGuestbookAsync(pollId: string): Promise<GuestbookEntry[]> {
  // 1. Try Supabase
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('guestbook')
        .select('id, poll_id, display_name, message, created_at')
        .eq('poll_id', pollId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && data) {
        return data.map((row: any) => ({
          id: String(row.id),
          pollId: row.poll_id || pollId,
          nickname: row.display_name || '선거인',
          message: row.message,
          createdAt: row.created_at,
        }));
      }
    } catch (err) {
      console.warn('[Supabase fetchGuestbookAsync error]', err);
    }
  }

  return [];
}

export async function addGuestbookAsync(
  pollId: string,
  nickname: string,
  message: string
): Promise<GuestbookEntry> {
  const newEntry: GuestbookEntry = {
    id: 'gb_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6),
    pollId,
    nickname,
    message,
    createdAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const userId = await ensureAnonymousAuth();
      if (userId) {
        await supabase.from('guestbook').insert([
          {
            poll_id: pollId,
            user_id: userId,
            display_name: nickname,
            message,
          },
        ]);
      }
    } catch (err) {
      console.warn('[Supabase addGuestbookAsync error]', err);
    }
  }

  return newEntry;
}
