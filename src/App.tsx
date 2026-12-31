import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import confetti from 'canvas-confetti';

import {
  AvatarType,
  AVATAR_STORAGE_KEY,
  NICKNAME_STORAGE_KEY,
  EntryStage,
  normalizeAvatarType,
  Candidate,
  StationZone,
  PollStation,
  PollChannelData,
  normalizeResultVisibility,
  normalizePollTheme,
  isDeletedImageSentinel,
  sanitizeCandidateImageUrl,
  isUnlimitedMaxVoters,
} from './types';
import { sounds, playEmoteSound } from './sound';
import {
  createProceduralAvatar,
  createNameTagSprite,
  disposeNameTagSprite,
  CharacterController,
  EmoteId,
  AvatarOutfitTheme,
} from './scene/avatar';
import { buildPollingStationEnvironment, EnvironmentResult } from './scene/environment';
import {
  PRESET_POLLS,
  getAllPolls,
  getPollTallies,
  generateRandomNickname,
  isPollExpired,
  isPollPermanent,
  computeOfficialStationNumber,
  getPollWinnerSummary,
  formatScheduledDeadlineKorean,
  isRemovedOfficialPoll,
  deletePollAsync,
} from './data/presetPolls';
import {
  ensureAnonymousAuth,
  ensurePresetPollsSeeded,
  ensurePollAndOptionsExist,
  fetchVoteversePolls,
  fetchPollById,
  castVote,
  subscribePollRealtime,
  subscribeAllPollsRealtime,
  subscribePollsMetaRealtime,
  closePollNow,
  verifyPollOperatorPin,
  unlockPollAdminSession,
  isPollOwnerOrAdmin,
  isProtectedOfficialPoll,
  joinLobbyIndexTracker,
  subscribeLobbyPresenceCounts,
  getLobbyPollPresenceCount,
  checkHasVotedVoteverse,
  checkMyVoteStatus,
  getLocalVoteStatusSnapshot,
  saveLocalVoteCertificateRecord,
  fetchPollTalliesFromDB,
  joinMultiplayerRoom,
  getMultiplayerSessionId,
  RemotePlayer,
  MultiplayerRoomHandle,
  fetchGuestbook,
  postGuestbookMessage,
  subscribeGuestbookRealtime,
  GuestbookMessage,
  resetMyVote,
  clearLocalVoteCache,
  RealtimeOptionUpdatePayload,
  verifyMasterAdminPin,
  isMasterAdminModeActive,
  setMasterAdminModeActive,
} from './lib/voteverseBackend';

import { AvatarSelectModal } from './components/AvatarSelectModal';
import { PollAvatarEntryModal } from './components/PollAvatarEntryModal';
import { EditCandidatesModal, SavedPollEditResult } from './components/EditCandidatesModal';
import { SignatureModal } from './components/SignatureModal';
import { BallotPaperModal } from './components/BallotPaperModal';
import { ResultsModal } from './components/ResultsModal';
import { CertificateModal } from './components/CertificateModal';
import { VirtualJoystick } from './components/VirtualJoystick';
import { CollapsibleHUD } from './components/CollapsibleHUD';
import { ExitModal } from './components/ExitModal';
import {
  Plus,
  Minus,
  RotateCw,
  Crosshair,
  Loader2,
  Lock,
  Crown,
  X,
  ClipboardCheck,
  RotateCcw,
  FileCheck,
  BarChart3,
} from 'lucide-react';

// Pre-allocated reusable vectors for zero-GC loop
const _playerDir = new THREE.Vector3();
const _camFocusWorld = new THREE.Vector3();
const _projectedAvatarPos = new THREE.Vector3();

// Spherical Free Camera Constants (Initial values match classic quarter-view diagonal)
const CAM_DEFAULT_AZIMUTH = Math.atan2(-4.3, 8.3); // ~ -0.478 rad (-27.4°)
const CAM_DEFAULT_POLAR = Math.atan2(7.0, Math.hypot(-4.3, 8.3)); // ~ 0.643 rad (36.8° elevation)
const CAM_DEFAULT_DISTANCE = Math.hypot(-4.3, 7.0, 8.3); // ~ 11.68m
const CAM_MIN_POLAR = 0.28; // ~16° low eye-level view (never dips below floor)
const CAM_MAX_POLAR = 1.32; // ~75.6° high top-down overview
const CAM_MIN_DISTANCE = 4.0;
const CAM_MAX_DISTANCE = 22.0;
const CAM_FOCUS_HEIGHT = 0.9;
const CAM_PAN_BOUND_X = 10.2;
const CAM_PAN_BOUND_Z = 8.2;

function isEditableInputFocused(target?: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  return Boolean(
    el?.tagName === 'INPUT' ||
      el?.tagName === 'TEXTAREA' ||
      el?.tagName === 'SELECT' ||
      el?.isContentEditable ||
      el?.dataset?.posterPasteZone === 'true' ||
      active?.tagName === 'INPUT' ||
      active?.tagName === 'TEXTAREA' ||
      active?.tagName === 'SELECT' ||
      active?.isContentEditable ||
      active?.dataset?.posterPasteZone === 'true'
  );
}

function getInitialPollParamFromUrl(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('poll');
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function resolvePollOutfitTheme(
  poll?: Pick<PollStation, 'id' | 'theme'> | null
): AvatarOutfitTheme {
  if (!poll) return 'default';
  const effTheme = normalizePollTheme(poll.theme, poll.id);
  if (effTheme === 'winter') return 'winter';
  if (effTheme === 'cinema') return 'cinema';
  return 'default';
}

function getSpawnOffsetFromId(peerId: string): { dx: number; dz: number } {
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < peerId.length; i++) {
    const ch = peerId.charCodeAt(i);
    h1 = (h1 * 31 + ch) & 0xffff;
    h2 = (h2 * 37 + ch * 7) & 0xffff;
  }
  const dx = ((h1 / 0xffff) * 2 - 1) * 0.7;
  const dz = ((h2 / 0xffff) * 2 - 1) * 0.7;
  return { dx, dz };
}

// Build official 100-voter channel summary & breakdown strictly from live DB candidate totals + online concurrency
function buildOfficialChannelState(
  cands: Candidate[],
  onlineCount: number = 0
): {
  activeChannelIndex: number;
  channelVotes: number;
  totalCumulativeVotes: number;
  allChannels: PollChannelData[];
} {
  const total = cands.reduce((s, c) => s + (Number(c.votes) || 0), 0);
  const voteChannelCount = Math.floor(total / 100) + 1;
  const activeChannelIndex = computeOfficialStationNumber(total, onlineCount);
  const channelVotes = total % 100;

  const createEmptyVotesMap = (): Record<string, number> => {
    const emptyVotes: Record<string, number> = {};
    cands.forEach((c) => {
      emptyVotes[c.id] = 0;
    });
    return emptyVotes;
  };

  const allChannels: PollChannelData[] = [];
  if (total === 0) {
    allChannels.push({ channelIndex: 1, votes: createEmptyVotesMap(), totalVotes: 0 });
  } else {
    const remainingByCand = cands.map((c) => ({ id: c.id, rem: Number(c.votes) || 0 }));
    for (let chIdx = 1; chIdx <= voteChannelCount; chIdx++) {
      const votesMap = createEmptyVotesMap();
      const chCap = chIdx < voteChannelCount ? 100 : channelVotes;
      let chTotal = 0;
      const totalRem = remainingByCand.reduce((s, r) => s + r.rem, 0);
      if (chCap > 0 && totalRem > 0) {
        if (chIdx === voteChannelCount) {
          remainingByCand.forEach((r) => {
            votesMap[r.id] = r.rem;
            chTotal += r.rem;
            r.rem = 0;
          });
        } else {
          let allocated = 0;
          remainingByCand.forEach((r, idx) => {
            if (idx === remainingByCand.length - 1) {
              const take = Math.min(r.rem, chCap - allocated);
              votesMap[r.id] = take;
              r.rem -= take;
              allocated += take;
            } else {
              const share = Math.min(r.rem, Math.floor((r.rem / totalRem) * chCap));
              votesMap[r.id] = share;
              r.rem -= share;
              allocated += share;
            }
          });
          for (const r of remainingByCand) {
            if (allocated >= chCap) break;
            const add = Math.min(r.rem, chCap - allocated);
            if (add > 0) {
              votesMap[r.id] += add;
              r.rem -= add;
              allocated += add;
            }
          }
          chTotal = allocated;
        }
      }
      allChannels.push({ channelIndex: chIdx, votes: votesMap, totalVotes: chTotal });
    }
  }

  for (let extraIdx = allChannels.length + 1; extraIdx <= activeChannelIndex; extraIdx++) {
    allChannels.push({
      channelIndex: extraIdx,
      votes: createEmptyVotesMap(),
      totalVotes: 0,
    });
  }

  return {
    activeChannelIndex,
    channelVotes,
    totalCumulativeVotes: total,
    allChannels,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  // App Entry Stage ('resolving_link' | 'lobby' | 'in_room') + Local Avatar Spawn State
  const [entryStage, setEntryStage] = useState<EntryStage>(() =>
    getInitialPollParamFromUrl() ? 'resolving_link' : 'lobby'
  );
  const [isAvatarSpawned, setIsAvatarSpawned] = useState<boolean>(false);
  const isAvatarSpawnedRef = useRef<boolean>(false);
  const avatarSpawnAnimRef = useRef<{
    active: boolean;
    elapsed: number;
    duration: number;
    fromScale: number;
  }>({
    active: false,
    elapsed: 0,
    duration: 0.26,
    fromScale: 0.2,
  });
  const isInRoom = entryStage === 'in_room';
  const isActiveInRoom = isInRoom && isAvatarSpawned;

  // Shared session set of unlocked private poll IDs (across Lobby code entry, creation, and direct invite links)
  const [unlockedPrivatePollIds, setUnlockedPrivatePollIds] = useState<Set<string>>(
    () => new Set()
  );
  const handleUnlockPrivatePoll = useCallback((pollId: string) => {
    setUnlockedPrivatePollIds((prev) => {
      if (prev.has(pollId)) return prev;
      const next = new Set(prev);
      next.add(pollId);
      return next;
    });
  }, []);

  const [nickname, setNickname] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(NICKNAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore storage error
    }
    return generateRandomNickname();
  });
  const [avatarType, setAvatarType] = useState<AvatarType>(() => {
    try {
      return normalizeAvatarType(localStorage.getItem(AVATAR_STORAGE_KEY));
    } catch {
      return 'male_1';
    }
  });

  // All Polls (synced with Supabase DB for Lobby & Realtime)
  const [allPolls, setAllPolls] = useState<PollStation[]>(() =>
    getAllPolls().filter((p) => !isRemovedOfficialPoll(p))
  );

  // Currently Selected Polling Station / Poll
  const [currentPoll, setCurrentPoll] = useState<PollStation>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const pollQuery = urlParams.get('poll');
      const all = getAllPolls().filter((p) => !isRemovedOfficialPoll(p));
      if (pollQuery && !isRemovedOfficialPoll({ id: pollQuery })) {
        const found = all.find((p) => p.id === pollQuery);
        if (found) return found;
      }
      return all[0];
    } catch {
      return getAllPolls().filter((p) => !isRemovedOfficialPoll(p))[0];
    }
  });
  const currentPollRef = useRef<PollStation>(currentPoll);
  useEffect(() => {
    currentPollRef.current = currentPoll;
  }, [currentPoll]);

  const effectivePollTheme = normalizePollTheme(currentPoll.theme, currentPoll.id);
  const isWinterTheme = effectivePollTheme === 'winter';
  const isWinterThemeRef = useRef<boolean>(isWinterTheme);
  useEffect(() => {
    isWinterThemeRef.current = isWinterTheme;
  }, [isWinterTheme]);

  const isCinemaTheme = effectivePollTheme === 'cinema';
  const isCinemaThemeRef = useRef<boolean>(isCinemaTheme);
  useEffect(() => {
    isCinemaThemeRef.current = isCinemaTheme;
  }, [isCinemaTheme]);

  const outfitTheme: AvatarOutfitTheme = resolvePollOutfitTheme(currentPoll);
  const outfitThemeRef = useRef<AvatarOutfitTheme>(outfitTheme);
  useEffect(() => {
    outfitThemeRef.current = outfitTheme;
  }, [outfitTheme]);

  // Official Channel system state ("온라인 갓바위" 방식 100명 단위 자동 증설)
  const [officialChannelState, setOfficialChannelState] = useState<{
    activeChannelIndex: number;
    channelVotes: number;
    totalCumulativeVotes: number;
    allChannels: PollChannelData[];
  }>(() =>
    currentPoll.isOfficial
      ? buildOfficialChannelState(currentPoll.candidates)
      : {
          activeChannelIndex: 1,
          channelVotes: 0,
          totalCumulativeVotes: 0,
          allChannels: [],
        }
  );

  // Voting Progress Pipeline
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [hasBallot, setHasBallot] = useState<boolean>(false);
  const [hasStamped, setHasStamped] = useState<boolean>(false);
  const [userVoteId, setUserVoteId] = useState<string | null>(null);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null);
  const votedOptionIdRef = useRef<string | null>(null);
  const [hasVoted, setHasVoted] = useState<boolean>(false);
  const [voteTimestamp, setVoteTimestamp] = useState<string>('');
  const [hasSavedCert, setHasSavedCert] = useState<boolean>(false);

  // Candidates & Real-time votes for the current poll
  const [candidates, setCandidates] = useState<Candidate[]>(() =>
    currentPoll.isOfficial ? currentPoll.candidates : getPollTallies(currentPoll)
  );

  const handlePollsUpdated = useCallback((updated: PollStation[]) => {
    const cleaned = updated.filter((p) => !isRemovedOfficialPoll(p));
    setAllPolls(cleaned);
    const activeUpdated = cleaned.find((p) => p.id === currentPollRef.current.id);
    if (activeUpdated) {
      currentPollRef.current = activeUpdated;
      setCurrentPoll(activeUpdated);
      setCandidates(activeUpdated.candidates);
    }
  }, []);

  // Modal Open States
  const [isSignatureOpen, setIsSignatureOpen] = useState<boolean>(false);
  const [isBallotPaperOpen, setIsBallotPaperOpen] = useState<boolean>(false);
  const [isResultsOpen, setIsResultsOpen] = useState<boolean>(false);
  const [isCertificateOpen, setIsCertificateOpen] = useState<boolean>(false);
  const [isExitModalOpen, setIsExitModalOpen] = useState<boolean>(false);
  const [alreadyVotedModalZone, setAlreadyVotedModalZone] = useState<
    'desk' | 'booth' | 'box' | null
  >(null);
  const [isRevotingFromModal, setIsRevotingFromModal] = useState<boolean>(false);
  const isCheckingVoterRollRef = useRef<boolean>(false);
  const [isChangingAvatar, setIsChangingAvatar] = useState<boolean>(false);
  const [isMasterAdmin, setIsMasterAdmin] = useState<boolean>(() => isMasterAdminModeActive());
  const [isMasterPinModalOpen, setIsMasterPinModalOpen] = useState<boolean>(false);
  const [masterPinInput, setMasterPinInput] = useState<string>('');
  const [masterPinError, setMasterPinError] = useState<string | null>(null);
  const [pinPromptPoll, setPinPromptPoll] = useState<PollStation | null>(null);
  const [operatorPinInput, setOperatorPinInput] = useState<string>('');
  const [operatorPinError, setOperatorPinError] = useState<string | null>(null);
  const [verifiedOperatorPin, setVerifiedOperatorPin] = useState<string>('');
  const [editingTargetPoll, setEditingTargetPoll] = useState<PollStation | null>(null);
  const [lobbyResultsPoll, setLobbyResultsPoll] = useState<{
    poll: PollStation;
    openOfficialDocs?: boolean;
  } | null>(null);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  // Interaction & Nearby Detection
  const [activeZoneNear, setActiveZoneNear] = useState<StationZone | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(false);
  const [guestbookMessages, setGuestbookMessages] = useState<GuestbookMessage[]>([]);
  const [isGuestbookLoading, setIsGuestbookLoading] = useState<boolean>(false);

  // Supabase authenticated anonymous user ID (pre-warmed for DB voting/guestbook)
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  // Per-tab unique ID via sessionStorage so multiple tabs/windows & cross-device users always show as distinct 3D avatars
  const multiplayerPeerId = useRef<string>(getMultiplayerSessionId()).current;
  // Deterministic ±0.7m spawn offset so simultaneous entrants never overlap identically
  const spawnPos = useRef<{ x: number; z: number }>(
    (() => {
      const { dx, dz } = getSpawnOffsetFromId(multiplayerPeerId);
      return { x: -6.5 + dx, z: 0.5 + dz };
    })()
  ).current;

  // Mutable refs for Three.js engine and input
  const playerRef = useRef<CharacterController | null>(null);
  const playerNameTagRef = useRef<{ sprite: THREE.Sprite; text: string } | null>(null);
  const npcRef = useRef<CharacterController | null>(null);
  const envResultRef = useRef<EnvironmentResult | null>(null);

  const syncLocalPlayerNameTag = useCallback(
    (targetAvatar: CharacterController | null, rawName: string) => {
      if (!targetAvatar) return;
      const cleanName = (rawName || '').trim() || '선거인';
      const current = playerNameTagRef.current;
      if (current && current.text === cleanName) {
        if (current.sprite.parent !== targetAvatar.group) {
          targetAvatar.group.add(current.sprite);
        }
        return;
      }
      if (current) {
        if (current.sprite.parent) {
          current.sprite.parent.remove(current.sprite);
        }
        disposeNameTagSprite(current.sprite);
      }
      const nextSprite = createNameTagSprite(cleanName);
      targetAvatar.group.add(nextSprite);
      playerNameTagRef.current = { sprite: nextSprite, text: cleanName };
    },
    []
  );
  const keysPressed = useRef<{ [key: string]: boolean }>({});
  const joystickVector = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isMovingRef = useRef<boolean>(false);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ballotDropMeshRef = useRef<THREE.Mesh | null>(null);
  const isDroppingBallotRef = useRef<boolean>(false);
  const ballotDropProgressRef = useRef<number>(0);

  const hasVotedRef = useRef<boolean>(false);
  useEffect(() => {
    hasVotedRef.current = hasVoted;
  }, [hasVoted]);

  const isExitModalOpenRef = useRef<boolean>(false);
  useEffect(() => {
    isExitModalOpenRef.current = isExitModalOpen;
  }, [isExitModalOpen]);
  const hasTouchedExitRef = useRef<boolean>(false);
  const isCastingRef = useRef<boolean>(false);

  const handleJoystickMove = useCallback((vec: { x: number; y: number }) => {
    joystickVector.current = vec;
  }, []);
  const handleJoystickStop = useCallback(() => {
    joystickVector.current = { x: 0, y: 0 };
  }, []);

  // Spherical Orbit + Pitch + Zoom + Pan Camera State
  const cameraStateRef = useRef({
    targetAzimuth: CAM_DEFAULT_AZIMUTH,
    currentAzimuth: CAM_DEFAULT_AZIMUTH,
    targetPolar: CAM_DEFAULT_POLAR,
    currentPolar: CAM_DEFAULT_POLAR,
    targetDistance: CAM_DEFAULT_DISTANCE,
    currentDistance: CAM_DEFAULT_DISTANCE,
    targetPanOffset: new THREE.Vector3(0, 0, 0),
    currentPanOffset: new THREE.Vector3(0, 0, 0),
    baseFocus: new THREE.Vector3(spawnPos.x + 0.5, CAM_FOCUS_HEIGHT, spawnPos.z - 0.5),
  });

  // Floating 3D-to-2D projected avatar anchor chip ref (shown when panned away; guarded against behind-camera z > 1)
  const pannedAvatarBadgeRef = useRef<HTMLButtonElement | null>(null);

  // Track whether 3D world keyboard/camera controls are currently allowed (strictly only after avatar is spawned with no open modals)
  const canControl3DRef = useRef<boolean>(false);
  useEffect(() => {
    const allowed =
      isActiveInRoom &&
      !isChangingAvatar &&
      !isMasterPinModalOpen &&
      !pinPromptPoll &&
      !editingTargetPoll &&
      !isSignatureOpen &&
      !isBallotPaperOpen &&
      !isResultsOpen &&
      !isCertificateOpen &&
      !isExitModalOpen &&
      !alreadyVotedModalZone &&
      !lobbyResultsPoll;
    canControl3DRef.current = allowed;
    if (!allowed) {
      keysPressed.current = {};
    }
  }, [
    isActiveInRoom,
    isChangingAvatar,
    isMasterPinModalOpen,
    pinPromptPoll,
    editingTargetPoll,
    isSignatureOpen,
    isBallotPaperOpen,
    isResultsOpen,
    isCertificateOpen,
    isExitModalOpen,
    alreadyVotedModalZone,
    lobbyResultsPoll,
  ]);

  // Camera Quick-Control Actions (shared by right-edge quick bar & keyboard shortcuts)
  const handleCameraZoomIn = useCallback(() => {
    const cam = cameraStateRef.current;
    cam.targetDistance = THREE.MathUtils.clamp(
      cam.targetDistance - 2.2,
      CAM_MIN_DISTANCE,
      CAM_MAX_DISTANCE
    );
  }, []);

  const handleCameraZoomOut = useCallback(() => {
    const cam = cameraStateRef.current;
    cam.targetDistance = THREE.MathUtils.clamp(
      cam.targetDistance + 2.2,
      CAM_MIN_DISTANCE,
      CAM_MAX_DISTANCE
    );
  }, []);

  const handleCameraRotate90 = useCallback(() => {
    const cam = cameraStateRef.current;
    cam.targetAzimuth += Math.PI / 2;
  }, []);

  const handleCameraReset = useCallback(() => {
    const cam = cameraStateRef.current;
    let diff = (CAM_DEFAULT_AZIMUTH - cam.currentAzimuth) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    cam.targetAzimuth = cam.currentAzimuth + diff;
    cam.targetPolar = CAM_DEFAULT_POLAR;
    cam.targetDistance = CAM_DEFAULT_DISTANCE;
    cam.targetPanOffset.set(0, 0, 0);
  }, []);

  // Multiplayer Realtime Room & Remote Avatars Map
  const remoteAvatarsRef = useRef<
    Map<
      string,
      {
        controller: CharacterController;
        nameTag: THREE.Sprite;
        nickname: string;
        avatarType: AvatarType;
        targetX: number;
        targetZ: number;
        targetRotY: number;
        isMoving: boolean;
        lastSeen: number;
        lastEmoteSeq?: number;
        popAnimElapsed?: number;
      }
    >
  >(new Map());
  const roomHandleRef = useRef<MultiplayerRoomHandle | null>(null);
  const remoteEmoteSoundTimeRef = useRef<Map<string, number>>(new Map());
  const presenceCountRef = useRef<number>(1);
  const lobbyPollCountRef = useRef<number>(0);
  const onlineCountRef = useRef<number>(1);
  useEffect(() => {
    onlineCountRef.current = onlineCount;
  }, [onlineCount]);
  const nicknameRef = useRef<string>(nickname);
  useEffect(() => {
    nicknameRef.current = nickname;
  }, [nickname]);
  const avatarTypeRef = useRef<AvatarType>(avatarType);
  useEffect(() => {
    avatarTypeRef.current = avatarType;
  }, [avatarType]);
  const lastBroadcastTimeRef = useRef<number>(0);
  const lastBroadcastPosRef = useRef<{ x: number; z: number; rotY: number }>({
    x: spawnPos.x,
    z: spawnPos.z,
    rotY: Math.PI,
  });
  const lastSentMovingRef = useRef<boolean>(false);

  // Step synchronization with Environment beacon indicators
  useEffect(() => {
    if (envResultRef.current) {
      envResultRef.current.updateBeaconActive(currentStep);
    }
  }, [currentStep]);

  // Keep browser URL query (?poll=ID) synchronized with entryStage
  useEffect(() => {
    if (entryStage === 'resolving_link') return;
    try {
      const url = new URL(window.location.origin + window.location.pathname);
      if (entryStage === 'lobby') {
        url.searchParams.delete('poll');
      } else if (currentPoll?.id) {
        url.searchParams.set('poll', currentPoll.id);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore URL replace error
    }
  }, [entryStage, currentPoll.id]);

  // Initial mount: pre-warm anonymous auth, resolve ?poll=ID direct invite link if present, and seed/load poll list
  useEffect(() => {
    let isMounted = true;
    const initialPollQuery = getInitialPollParamFromUrl();

    ensureAnonymousAuth().then((uid) => {
      if (isMounted && uid) {
        setAuthUserId(uid);
      }
    });

    if (initialPollQuery) {
      // a) ?poll=ID invite link: resolve single poll (public, official, OR private) and go straight to 'avatar_entry'
      fetchPollById(initialPollQuery).then((resolvedPoll) => {
        if (!isMounted) return;
        if (resolvedPoll) {
          const nextOutfitTheme = resolvePollOutfitTheme(resolvedPoll);
          currentPollRef.current = resolvedPoll;
          isWinterThemeRef.current = nextOutfitTheme === 'winter';
          isCinemaThemeRef.current = nextOutfitTheme === 'cinema';
          outfitThemeRef.current = nextOutfitTheme;
          setCurrentPoll(resolvedPoll);
          setCandidates(resolvedPoll.candidates);
          if (resolvedPoll.isOfficial) {
            setOfficialChannelState(
              buildOfficialChannelState(resolvedPoll.candidates, onlineCountRef.current)
            );
          } else {
            setOfficialChannelState({
              activeChannelIndex: 1,
              channelVotes: 0,
              totalCumulativeVotes: 0,
              allChannels: [],
            });
          }
          setAllPolls((prev) => [
            resolvedPoll,
            ...prev.filter((p) => p.id !== resolvedPoll.id && !isRemovedOfficialPoll(p)),
          ]);
          isAvatarSpawnedRef.current = false;
          setIsAvatarSpawned(false);
          if (playerRef.current) {
            playerRef.current.setOutfitTheme(nextOutfitTheme);
            playerRef.current.group.visible = false;
          }
          npcRef.current?.setOutfitTheme(nextOutfitTheme);
          setEntryStage('in_room');
        } else {
          // Deleted or non-existent poll ID -> clean URL, notify user, and transition to 'lobby'
          try {
            const cleanUrl = new URL(window.location.origin + window.location.pathname);
            cleanUrl.searchParams.delete('poll');
            window.history.replaceState({}, '', cleanUrl.toString());
          } catch {
            // ignore
          }
          showToastRef.current('존재하지 않거나 마감 삭제된 투표소입니다. 전체 로비로 이동합니다.');
          setEntryStage('lobby');
        }
      });
    }

    // Background hydrate full public/official poll catalog for Lobby
    ensurePresetPollsSeeded()
      .then(() => fetchVoteversePolls())
      .then((fetched) => {
        if (!isMounted || !fetched || fetched.length === 0) return;
        const cleaned = fetched.filter((p) => !isRemovedOfficialPoll(p));
        setAllPolls((prev) => {
          // Preserve any resolved private poll in memory so switching back or viewing works seamlessly
          const currentActive = currentPollRef.current;
          if (
            currentActive &&
            currentActive.category === 'private' &&
            !cleaned.some((p) => p.id === currentActive.id)
          ) {
            return [currentActive, ...cleaned];
          }
          return cleaned;
        });

        if (!initialPollQuery) {
          const matched = cleaned.find((p) => p.id === currentPollRef.current.id) || cleaned[0];
          if (matched) {
            currentPollRef.current = matched;
            setCurrentPoll(matched);
            setCandidates(matched.candidates);
            if (matched.isOfficial) {
              setOfficialChannelState(
                buildOfficialChannelState(matched.candidates, onlineCountRef.current)
              );
            }
          }
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // 1-second timer so short 1-min / 3-min polls automatically transition to closed observer mode in real time
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const mergeRealtimeCandidatePayload = useCallback(
    (c: Candidate, payload: RealtimeOptionUpdatePayload, _isOfficial?: boolean): Candidate => {
      if (c.id !== payload.optionId) return c;
      const rawImg = payload.hasImageField ? payload.imageUrl : undefined;
      const imgDeleted = payload.hasImageField && isDeletedImageSentinel(rawImg);
      const nextImg = payload.hasImageField ? sanitizeCandidateImageUrl(rawImg) : c.imageUrl;
      return {
        ...c,
        votes: payload.votes,
        ...(payload.symbolNumber ? { symbolNumber: payload.symbolNumber } : {}),
        ...(payload.party ? { party: payload.party } : {}),
        ...(payload.title ? { title: payload.title } : {}),
        ...(payload.subtitle !== undefined
          ? { subtitle: payload.subtitle, description: payload.subtitle }
          : {}),
        ...(payload.badgeColor ? { badgeColor: payload.badgeColor } : {}),
        ...(payload.accentBg ? { accentBg: payload.accentBg } : {}),
        ...(payload.hasImageField
          ? {
              imageUrl: nextImg,
              ...(imgDeleted || nextImg ? { imageCrop: undefined } : {}),
            }
          : {}),
      };
    },
    []
  );

  // Global Realtime subscription for all poll_options & poll close / candidate update / 0-vote reset events
  useEffect(() => {
    const unsubscribeAll = subscribeAllPollsRealtime((payload) => {
      const { pollId } = payload;
      setAllPolls((prevPolls) =>
        prevPolls.map((p) =>
          p.id !== pollId
            ? p
            : {
                ...p,
                candidates: p.candidates.map((c) =>
                  mergeRealtimeCandidatePayload(c, payload, p.isOfficial)
                ),
              }
        )
      );

      if (pollId === currentPollRef.current.id) {
        const isOfficial = currentPollRef.current.isOfficial;
        setCandidates((prev) => {
          const next = prev.map((c) => mergeRealtimeCandidatePayload(c, payload, isOfficial));
          if (isOfficial) {
            setOfficialChannelState(buildOfficialChannelState(next, onlineCountRef.current));
          }
          return next;
        });
        setCurrentPoll((prev) => {
          if (prev.id !== pollId) return prev;
          const updatedPoll = {
            ...prev,
            candidates: prev.candidates.map((c) =>
              mergeRealtimeCandidatePayload(c, payload, prev.isOfficial)
            ),
          };
          currentPollRef.current = updatedPoll;
          return updatedPoll;
        });
      }
    });

    const unsubscribeMeta = subscribePollsMetaRealtime(
      (pollId, expiresAt) => {
        setAllPolls((prevPolls) =>
          prevPolls.map((p) => (p.id === pollId ? { ...p, isPermanent: false, expiresAt } : p))
        );
        if (pollId === currentPollRef.current.id) {
          setCurrentPoll((prev) => {
            if (prev.id !== pollId) return prev;
            const next = { ...prev, isPermanent: false, expiresAt };
            currentPollRef.current = next;
            return next;
          });
        }
        setNowTs(Date.now());
      },
      (pollId, updatedCandidates, pollMeta) => {
        const applyPollMeta = (base: PollStation): PollStation => {
          const nextPerm =
            typeof pollMeta?.isPermanent === 'boolean' ? pollMeta.isPermanent : base.isPermanent;
          const nextExpires = nextPerm
            ? undefined
            : pollMeta?.expiresAt === null
            ? undefined
            : typeof pollMeta?.expiresAt === 'number'
            ? pollMeta.expiresAt
            : base.expiresAt;
          return {
            ...base,
            title: pollMeta?.title || base.title,
            description:
              pollMeta?.description !== undefined ? pollMeta.description : base.description,
            theme: pollMeta?.theme ? normalizePollTheme(pollMeta.theme, base.id) : base.theme,
            ...(pollMeta?.category ? { category: pollMeta.category } : {}),
            ...(typeof pollMeta?.maxVoters === 'number' ? { maxVoters: pollMeta.maxVoters } : {}),
            ...(typeof nextPerm === 'boolean' ? { isPermanent: nextPerm } : {}),
            expiresAt: nextExpires,
            ...(typeof pollMeta?.durationHours === 'number'
              ? { durationHours: pollMeta.durationHours }
              : {}),
            ...(pollMeta?.resultVisibility
              ? { resultVisibility: normalizeResultVisibility(pollMeta.resultVisibility) }
              : {}),
            candidates: updatedCandidates,
          };
        };

        setAllPolls((prevPolls) =>
          prevPolls.map((p) => (p.id === pollId ? applyPollMeta(p) : p))
        );
        if (pollId === currentPollRef.current.id) {
          setCandidates(updatedCandidates);
          if (currentPollRef.current.isOfficial) {
            setOfficialChannelState(
              buildOfficialChannelState(updatedCandidates, onlineCountRef.current)
            );
          }
          setCurrentPoll((prev) => {
            if (prev.id !== pollId) return prev;
            const next = applyPollMeta(prev);
            currentPollRef.current = next;
            return next;
          });
        }
        setNowTs(Date.now());
      },
      (resetPollId) => {
        clearLocalVoteCache(resetPollId);
        setAllPolls((prevPolls) =>
          prevPolls.map((p) =>
            p.id === resetPollId
              ? { ...p, candidates: p.candidates.map((c) => ({ ...c, votes: 0 })) }
              : p
          )
        );
        if (resetPollId === currentPollRef.current.id) {
          setCandidates((prev) => {
            const zeroed = prev.map((c) => ({ ...c, votes: 0 }));
            if (currentPollRef.current.isOfficial) {
              setOfficialChannelState(buildOfficialChannelState(zeroed, onlineCountRef.current));
            }
            return zeroed;
          });
          setCurrentPoll((prev) => {
            if (prev.id !== resetPollId) return prev;
            const next = {
              ...prev,
              candidates: prev.candidates.map((c) => ({ ...c, votes: 0 })),
            };
            currentPollRef.current = next;
            return next;
          });
          hasVotedRef.current = false;
          votedOptionIdRef.current = null;
          setHasVoted(false);
          setVotedOptionId(null);
          setHasBallot(false);
          setHasStamped(false);
          setUserVoteId(null);
          setVoteTimestamp('');
          setHasSavedCert(false);
          setCurrentStep(1);
          setAlreadyVotedModalZone(null);
        }
      },
      (reopenedPollId, schedule) => {
        const applyReopen = (base: PollStation): PollStation => ({
          ...base,
          isPermanent: schedule.isPermanent,
          expiresAt: schedule.isPermanent
            ? undefined
            : typeof schedule.expiresAt === 'number'
            ? schedule.expiresAt
            : undefined,
          ...(typeof schedule.durationHours === 'number'
            ? { durationHours: schedule.durationHours }
            : {}),
        });

        setAllPolls((prevPolls) =>
          prevPolls.map((p) => (p.id === reopenedPollId ? applyReopen(p) : p))
        );
        if (reopenedPollId === currentPollRef.current.id) {
          setCurrentPoll((prev) => {
            if (prev.id !== reopenedPollId) return prev;
            const next = applyReopen(prev);
            currentPollRef.current = next;
            return next;
          });
        }
        setEditingTargetPoll((prev) =>
          prev && prev.id === reopenedPollId ? applyReopen(prev) : prev
        );
        setLobbyResultsPoll((prev) =>
          prev && prev.poll.id === reopenedPollId
            ? { ...prev, poll: applyReopen(prev.poll) }
            : prev
        );
        setNowTs(Date.now());
      }
    );

    return () => {
      unsubscribeAll();
      unsubscribeMeta();
    };
  }, [mergeRealtimeCandidatePayload]);

  // Apply authoritative MyVoteStatusResult to local voting pipeline states
  const applyResolvedMyVoteStatus = useCallback(
    (
      targetPollId: string,
      status: {
        hasVoted: boolean;
        optionId?: string;
        timestamp?: string;
        hasSavedCertificate?: boolean;
      }
    ) => {
      if (currentPollRef.current.id !== targetPollId) return;
      if (status.hasVoted) {
        hasVotedRef.current = true;
        votedOptionIdRef.current = status.optionId || null;
        setHasVoted(true);
        setVotedOptionId(status.optionId || null);
        // Strictly clear active ballot / stamp / selectedCandidate so returning voters cannot re-stamp or re-cast without revoting
        setHasBallot(false);
        setHasStamped(false);
        setUserVoteId(null);
        setCurrentStep(4);
        setHasSavedCert(Boolean(status.hasSavedCertificate || status.timestamp || true));
        setVoteTimestamp((prev) => status.timestamp || prev);
        setIsSignatureOpen(false);
        setIsBallotPaperOpen(false);
      } else {
        hasVotedRef.current = false;
        votedOptionIdRef.current = null;
        setHasVoted(false);
        setVotedOptionId(null);
        setHasBallot(false);
        setHasStamped(false);
        setUserVoteId(null);
        setVoteTimestamp('');
        setHasSavedCert(false);
        setCurrentStep(1);
        setAlreadyVotedModalZone(null);
      }
    },
    []
  );

  // Immediately check & synchronize current user's vote completion status upon poll entry / switch / refresh
  const syncMyVoteStatusForPoll = useCallback(
    async (targetPollId: string) => {
      if (!targetPollId) return;
      const localSnap = getLocalVoteStatusSnapshot(targetPollId);
      if (localSnap.hasVoted && currentPollRef.current.id === targetPollId) {
        applyResolvedMyVoteStatus(targetPollId, localSnap);
      }
      const authoritative = await checkMyVoteStatus(targetPollId);
      applyResolvedMyVoteStatus(targetPollId, authoritative);
      return authoritative;
    },
    [applyResolvedMyVoteStatus]
  );

  useEffect(() => {
    let isMounted = true;
    const pollId = currentPoll.id;
    const localSnap = getLocalVoteStatusSnapshot(pollId);
    if (localSnap.hasVoted) {
      applyResolvedMyVoteStatus(pollId, localSnap);
    }
    checkMyVoteStatus(pollId).then((status) => {
      if (!isMounted) return;
      applyResolvedMyVoteStatus(pollId, status);
    });
    return () => {
      isMounted = false;
    };
  }, [currentPoll.id, applyResolvedMyVoteStatus]);

  // Fetch authoritative candidate tallies from Supabase DB
  const syncTalliesFromDB = useCallback(async (poll: PollStation, base: Candidate[]) => {
    const dbCandidates = await fetchPollTalliesFromDB(poll.id, base);
    if (dbCandidates) {
      setAllPolls((prev) =>
        prev.map((p) => (p.id === poll.id ? { ...p, candidates: dbCandidates } : p))
      );

      // Guard against stale async responses if user already switched to another poll
      if (currentPollRef.current.id !== poll.id) {
        return;
      }

      setCandidates(dbCandidates);
      setCurrentPoll((prev) =>
        prev.id === poll.id ? { ...prev, candidates: dbCandidates } : prev
      );

      const dbTotal = dbCandidates.reduce((s, c) => s + c.votes, 0);

      // If DB totalVotes is 0 (DB wiped/reset), clear stale localStorage voted state so user can vote again
      if (dbTotal === 0) {
        let hadLocalVote = false;
        try {
          hadLocalVote = localStorage.getItem(`vps_user_voted_${poll.id}`) === 'true';
        } catch {
          hadLocalVote = false;
        }
        clearLocalVoteCache(poll.id);
        if (hadLocalVote || hasVotedRef.current) {
          hasVotedRef.current = false;
          votedOptionIdRef.current = null;
          setHasVoted(false);
          setVotedOptionId(null);
          setHasBallot(false);
          setHasStamped(false);
          setUserVoteId(null);
          setVoteTimestamp('');
          setHasSavedCert(false);
          setCurrentStep(1);
          setAlreadyVotedModalZone(null);
        }
      }

      if (poll.isOfficial) {
        setOfficialChannelState(buildOfficialChannelState(dbCandidates, onlineCountRef.current));
      }
    }
  }, []);

  // 4. ResultsModal(개표 전광판), 아바타 입장 대기, 또는 3D 투표소 진입 시 DB 조회 및 실시간 득표수 갱신
  useEffect(() => {
    if (!isInRoom && entryStage !== 'avatar_entry' && !isResultsOpen) return;

    const activePoll = currentPollRef.current;
    const presetSource = PRESET_POLLS.find((p) => p.id === activePoll.id);
    const authoritativeCandidates =
      activePoll.candidates && activePoll.candidates.length > 0
        ? activePoll.candidates
        : presetSource
        ? presetSource.candidates
        : [];

    setCandidates(authoritativeCandidates);
    syncTalliesFromDB(activePoll, authoritativeCandidates);

    const unsubscribe = subscribePollRealtime(activePoll.id, (payload) => {
      if (currentPollRef.current.id === activePoll.id) {
        const isOfficial = currentPollRef.current.isOfficial;
        setCandidates((prev) => {
          const next = prev.map((c) => mergeRealtimeCandidatePayload(c, payload, isOfficial));
          if (isOfficial) {
            setOfficialChannelState(buildOfficialChannelState(next, onlineCountRef.current));
          }
          return next;
        });
        setCurrentPoll((prev) => {
          if (prev.id !== activePoll.id) return prev;
          const next = {
            ...prev,
            candidates: prev.candidates.map((c) =>
              mergeRealtimeCandidatePayload(c, payload, prev.isOfficial)
            ),
          };
          currentPollRef.current = next;
          return next;
        });
      }
      setAllPolls((prevPolls) =>
        prevPolls.map((p) =>
          p.id !== activePoll.id
            ? p
            : {
                ...p,
                candidates: p.candidates.map((c) =>
                  mergeRealtimeCandidatePayload(c, payload, p.isOfficial)
                ),
              }
        )
      );
    });

    return () => {
      unsubscribe();
    };
  }, [currentPoll.id, isInRoom, entryStage, isResultsOpen, syncTalliesFromDB, mergeRealtimeCandidatePayload]);

  // Guestbook DB load & Realtime INSERT subscription
  useEffect(() => {
    if (!isInRoom && !isResultsOpen) return;

    let isMounted = true;
    setIsGuestbookLoading(true);

    fetchGuestbook(currentPoll.id)
      .then((entries) => {
        if (isMounted) {
          setGuestbookMessages(entries);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsGuestbookLoading(false);
        }
      });

    const unsubscribeGuestbook = subscribeGuestbookRealtime(currentPoll.id, (newEntry) => {
      if (!isMounted) return;
      setGuestbookMessages((prev) => {
        if (prev.some((e) => e.id === newEntry.id)) return prev;
        return [newEntry, ...prev].slice(0, 100);
      });
    });

    return () => {
      isMounted = false;
      unsubscribeGuestbook();
    };
  }, [currentPoll.id, isInRoom, isResultsOpen]);

  const handlePostGuestbook = useCallback(
    async (message: string): Promise<{ success: boolean; error?: string }> => {
      const res = await postGuestbookMessage(currentPoll.id, nickname, message);
      if (res.success && res.data) {
        setGuestbookMessages((prev) => [
          res.data!,
          ...prev.filter((item) => item.id !== res.data!.id),
        ]);
      }
      return { success: res.success, error: res.error };
    },
    [currentPoll.id, nickname]
  );

  const isPollClosedForBoard =
    !isPollPermanent(currentPoll) && Boolean(currentPoll.expiresAt && currentPoll.expiresAt <= nowTs);

  // Sync billboard, banner, poster wall, and 3D spatial theme/lighting ('classic' vs 'cinema')
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(isCinemaTheme ? '#161824' : 0xe6ddd0);
    }
    if (hemiLightRef.current) {
      if (isCinemaTheme) {
        hemiLightRef.current.color.set('#FFEEDB');
        hemiLightRef.current.groundColor.set('#3A2E39');
        hemiLightRef.current.intensity = 0.8;
      } else {
        hemiLightRef.current.color.setHex(0xfff7eb);
        hemiLightRef.current.groundColor.setHex(0xe8d5c0);
        hemiLightRef.current.intensity = 0.85;
      }
    }
    if (dirLightRef.current) {
      if (isCinemaTheme) {
        dirLightRef.current.color.set('#FFF0D6');
        dirLightRef.current.intensity = 1.0;
      } else {
        dirLightRef.current.color.setHex(0xfff1dc);
        dirLightRef.current.intensity = 0.95;
      }
    }

    if (envResultRef.current) {
      envResultRef.current.setCinemaTheme(isCinemaTheme);

      const total = candidates.reduce((s, c) => s + c.votes, 0);
      const results = candidates.map((c) => ({
        id: c.id,
        title: c.title,
        votes: c.votes,
        percent: total > 0 ? Math.round((c.votes / total) * 100) : 0,
      }));
      const hideResultsForBoard =
        normalizeResultVisibility(currentPoll.resultVisibility) === 'after_close' &&
        !isPollClosedForBoard;
      const scheduledDeadlineText =
        !isPollPermanent(currentPoll) && currentPoll.expiresAt
          ? formatScheduledDeadlineKorean(currentPoll.expiresAt)
          : '방장 개표 확정 시 공개';

      envResultRef.current.updateBillboardTexture(
        results,
        total,
        currentPoll.title,
        isPollClosedForBoard,
        {
          hideResults: hideResultsForBoard,
          scheduledDeadlineText,
        }
      );
      envResultRef.current.updateBannerTitle(currentPoll.title);
      envResultRef.current.updateElectionPosterWall(currentPoll.title, candidates);
      envResultRef.current.setWinterTheme(isWinterTheme);
    }
    playerRef.current?.setOutfitTheme(outfitTheme);
    npcRef.current?.setOutfitTheme(outfitTheme);
    for (const entry of remoteAvatarsRef.current.values()) {
      entry.controller.setOutfitTheme(outfitTheme);
    }
  }, [candidates, currentPoll, isPollClosedForBoard, isWinterTheme, isCinemaTheme, outfitTheme]);

  // Show quick toast notification
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  // 1. Realtime Presence & Broadcast Multiplayer Room Connection
  // Strictly connects ONLY the moment the user clicks an avatar and spawns (isActiveInRoom === true)
  useEffect(() => {
    if (!isActiveInRoom || !currentPoll?.id) return;

    const currentMap = remoteAvatarsRef.current;

    const refreshOnlineCount = () => {
      const nextCount = Math.max(
        1 + currentMap.size,
        presenceCountRef.current,
        lobbyPollCountRef.current
      );
      setOnlineCount((prev) => (prev === nextCount ? prev : nextCount));
    };

    const playRemoteEmoteSound = (peerId: string, emoteType: string) => {
      const nowMs = Date.now();
      const lastPlayedAt = remoteEmoteSoundTimeRef.current.get(peerId) || 0;
      if (nowMs - lastPlayedAt < 2500) return;
      remoteEmoteSoundTimeRef.current.set(peerId, nowMs);
      playEmoteSound(emoteType, true);
    };

    const upsertRemoteAvatar = (peer: RemotePlayer) => {
      if (!peer || !peer.userId || peer.userId === multiplayerPeerId) return;

      const parsedX = Number(peer.x);
      const parsedZ = Number(peer.z);
      const parsedRotY = Number(peer.rotY);
      const hasValidCoords = Number.isFinite(parsedX) && Number.isFinite(parsedZ);

      const normalizedPeerAvatar = normalizeAvatarType(peer.avatarType);
      const existing = currentMap.get(peer.userId);
      if (!existing) {
        if (!hasValidCoords) return;

        const safeRotY = Number.isFinite(parsedRotY) ? parsedRotY : 0;
        const controller = createProceduralAvatar(
          normalizedPeerAvatar,
          peer.userId,
          outfitThemeRef.current
        );
        controller.group.position.set(parsedX, 0, parsedZ);
        controller.lookAtAngle(safeRotY);

        const nameTag = createNameTagSprite(peer.nickname || '선거인');
        controller.group.add(nameTag);

        if (sceneRef.current) {
          sceneRef.current.add(controller.group);
        }

        let initialEmoteSeq = 0;
        if (peer.emoteId && peer.emoteSeq && peer.emoteSeq > 0) {
          initialEmoteSeq = peer.emoteSeq;
          controller.triggerEmote(peer.emoteEmoji || peer.emoteId, peer.emoteText, peer.emoteId);
          playRemoteEmoteSound(peer.userId, peer.emoteId);
        }

        currentMap.set(peer.userId, {
          controller,
          nameTag,
          nickname: peer.nickname || '선거인',
          avatarType: normalizedPeerAvatar,
          targetX: parsedX,
          targetZ: parsedZ,
          targetRotY: safeRotY,
          isMoving: Boolean(peer.isMoving),
          lastSeen: Date.now(),
          lastEmoteSeq: initialEmoteSeq,
        });
      } else {
        // Live-swap remote peer's 3D model if they switched between the 6 avatar variants
        if (normalizedPeerAvatar !== existing.avatarType) {
          const prevPos = existing.controller.group.position.clone();
          const prevRotY = existing.controller.group.rotation.y;
          existing.controller.group.remove(existing.nameTag);
          if (sceneRef.current) {
            sceneRef.current.remove(existing.controller.group);
          }
          existing.controller.dispose();

          const nextController = createProceduralAvatar(
            normalizedPeerAvatar,
            peer.userId,
            outfitThemeRef.current
          );
          nextController.group.position.copy(prevPos);
          nextController.lookAtAngle(prevRotY);
          nextController.group.scale.setScalar(0.3);
          nextController.group.add(existing.nameTag);

          if (sceneRef.current) {
            sceneRef.current.add(nextController.group);
          }
          existing.controller = nextController;
          existing.avatarType = normalizedPeerAvatar;
          existing.popAnimElapsed = 0;
        }
        if (peer.nickname && peer.nickname !== existing.nickname) {
          existing.controller.group.remove(existing.nameTag);
          disposeNameTagSprite(existing.nameTag);
          const nextTag = createNameTagSprite(peer.nickname);
          existing.controller.group.add(nextTag);
          existing.nameTag = nextTag;
          existing.nickname = peer.nickname;
        }
        if (hasValidCoords) {
          existing.targetX = parsedX;
          existing.targetZ = parsedZ;
        }
        if (Number.isFinite(parsedRotY)) {
          existing.targetRotY = parsedRotY;
        }
        existing.isMoving = Boolean(peer.isMoving);
        existing.lastSeen = Date.now();
        if (peer.emoteId && peer.emoteSeq && peer.emoteSeq > (existing.lastEmoteSeq || 0)) {
          existing.lastEmoteSeq = peer.emoteSeq;
          existing.controller.triggerEmote(
            peer.emoteEmoji || peer.emoteId,
            peer.emoteText,
            peer.emoteId
          );
          playRemoteEmoteSound(peer.userId, peer.emoteId);
        }
      }

      refreshOnlineCount();
    };

    const removeRemoteAvatar = (userId: string) => {
      const entry = currentMap.get(userId);
      if (entry) {
        entry.controller.group.remove(entry.nameTag);
        disposeNameTagSprite(entry.nameTag);
        if (sceneRef.current) {
          sceneRef.current.remove(entry.controller.group);
        }
        entry.controller.dispose();
        currentMap.delete(userId);
      }
      remoteEmoteSoundTimeRef.current.delete(userId);
      presenceCountRef.current = Math.min(presenceCountRef.current, 1 + currentMap.size);
      refreshOnlineCount();
    };

    const room = joinMultiplayerRoom(
      currentPoll.id,
      {
        userId: multiplayerPeerId,
        nickname: nicknameRef.current,
        avatarType: avatarTypeRef.current,
        x:
          playerRef.current && Number.isFinite(playerRef.current.group.position.x)
            ? playerRef.current.group.position.x
            : spawnPos.x,
        z:
          playerRef.current && Number.isFinite(playerRef.current.group.position.z)
            ? playerRef.current.group.position.z
            : spawnPos.z,
        rotY:
          playerRef.current && Number.isFinite(playerRef.current.group.rotation.y)
            ? playerRef.current.group.rotation.y
            : Math.PI,
      },
      {
        onPeerState: upsertRemoteAvatar,
        onPeerLeave: removeRemoteAvatar,
        onPresenceCount: (count) => {
          presenceCountRef.current = count;
          refreshOnlineCount();
        },
        onConnectionChange: (connected) => {
          setIsRealtimeConnected(connected);
        },
        onPeerEmote: ({ userId, emoteId, emoji, text, seq }) => {
          if (userId === multiplayerPeerId) return;
          const entry = currentMap.get(userId);
          if (entry && (!seq || seq > (entry.lastEmoteSeq || 0))) {
            if (seq) entry.lastEmoteSeq = seq;
            entry.controller.triggerEmote(emoji || emoteId, text, emoteId);
            playRemoteEmoteSound(userId, emoteId);
          }
        },
        onVoteCast: ({ userId, nickname: voterName }) => {
          // Toast notification ONLY - do NOT locally increment candidate tallies here
          if (userId !== multiplayerPeerId) {
            sounds.playChime();
            showToastRef.current(`🗳️ [${voterName}]님이 소중한 한 표를 행사했습니다!`);
          }
        },
      },
      { isOfficial: Boolean(currentPollRef.current.isOfficial) }
    );

    roomHandleRef.current = room;

    // 400ms heartbeat: continuously broadcast latest state via Broadcast & prune >12s inactive peers
    const heartbeatTimer = window.setInterval(() => {
      if (room.isSubscribed()) {
        const player = playerRef.current;
        const curX =
          player && Number.isFinite(player.group.position.x)
            ? player.group.position.x
            : spawnPos.x;
        const curZ =
          player && Number.isFinite(player.group.position.z)
            ? player.group.position.z
            : spawnPos.z;
        const curRotY =
          player && Number.isFinite(player.group.rotation.y)
            ? player.group.rotation.y
            : Math.PI;

        room.sendPlayerState({
          nickname: nicknameRef.current,
          avatarType: avatarTypeRef.current,
          x: curX,
          z: curZ,
          rotY: curRotY,
          isMoving: isMovingRef.current,
        });
      }

      const now = Date.now();
      let removedAny = false;
      for (const [id, entry] of currentMap.entries()) {
        if (now - entry.lastSeen > 12000) {
          entry.controller.group.remove(entry.nameTag);
          disposeNameTagSprite(entry.nameTag);
          if (sceneRef.current) {
            sceneRef.current.remove(entry.controller.group);
          }
          entry.controller.dispose();
          currentMap.delete(id);
          removedAny = true;
        }
      }
      if (removedAny) {
        presenceCountRef.current = Math.min(presenceCountRef.current, 1 + currentMap.size);
        refreshOnlineCount();
      }
    }, 400);

    return () => {
      window.clearInterval(heartbeatTimer);
      room.leave();
      roomHandleRef.current = null;

      // Clean up remote avatars on leaving/switching room
      for (const item of currentMap.values()) {
        item.controller.group.remove(item.nameTag);
        disposeNameTagSprite(item.nameTag);
        if (sceneRef.current) {
          sceneRef.current.remove(item.controller.group);
        }
        item.controller.dispose();
      }
      currentMap.clear();
      remoteEmoteSoundTimeRef.current.clear();
      presenceCountRef.current = 1;
      setOnlineCount(1);
      setIsRealtimeConnected(false);
    };
  }, [currentPoll?.id, isActiveInRoom, multiplayerPeerId]);

  // Track active station membership in global Lobby Presence index strictly ONLY after avatar is spawned
  useEffect(() => {
    if (!isActiveInRoom || !currentPoll?.id) return;
    const stopTracking = joinLobbyIndexTracker(multiplayerPeerId, currentPoll.id);
    const unsubscribeCounts = subscribeLobbyPresenceCounts((counts) => {
      const globalCount = counts[currentPoll.id] || 0;
      lobbyPollCountRef.current = globalCount;
      const merged = Math.max(1 + remoteAvatarsRef.current.size, presenceCountRef.current, globalCount);
      setOnlineCount((prev) => (prev === merged ? prev : merged));
    });
    return () => {
      lobbyPollCountRef.current = 0;
      unsubscribeCounts();
      stopTracking();
    };
  }, [isActiveInRoom, currentPoll?.id, multiplayerPeerId]);

  // Keep official 100-user auto-expanding channel state synced with both totalVotes and onlineCount
  useEffect(() => {
    if (currentPoll.isOfficial) {
      setOfficialChannelState(buildOfficialChannelState(candidates, onlineCount));
    } else {
      setOfficialChannelState({
        activeChannelIndex: 1,
        channelVotes: 0,
        totalCumulativeVotes: 0,
        allChannels: [],
      });
    }
  }, [currentPoll.id, currentPoll.isOfficial, candidates, onlineCount]);

  const totalVotes = candidates.reduce((s, c) => s + c.votes, 0);
  const maxCapacity = currentPoll.maxVoters || 100;
  // Official polls and unlimited-capacity polls never reach capacity lock
  const isCapacityReached =
    !currentPoll.isOfficial &&
    !isUnlimitedMaxVoters(currentPoll.maxVoters) &&
    totalVotes >= maxCapacity;
  const isCurrentPollClosed =
    !isPollPermanent(currentPoll) && Boolean(currentPoll.expiresAt && currentPoll.expiresAt <= nowTs);
  const showOperatorManageButton =
    !currentPoll.isOfficial && !isProtectedOfficialPoll(currentPoll);
  const currentWinnerSummary = getPollWinnerSummary(candidates);

  const resolveLatestPollForManage = useCallback(
    (targetPoll: PollStation): PollStation => {
      if (targetPoll.id === currentPollRef.current.id) {
        return {
          ...currentPollRef.current,
          candidates,
        };
      }
      return allPolls.find((p) => p.id === targetPoll.id) || targetPoll;
    },
    [allPolls, candidates]
  );

  // Toggle Super-Admin Master Operator Mode ('🔒' -> password modal -> '[👑 운영자 ON (잠금)]' -> instant lock OFF)
  const handleToggleMasterAdmin = useCallback(() => {
    if (isMasterAdmin) {
      sounds.playClick();
      setMasterAdminModeActive(false);
      setIsMasterAdmin(false);
      setEditingTargetPoll((prev) => (prev && isProtectedOfficialPoll(prev) ? null : prev));
      showToast('🔒 마스터 운영자 모드가 잠금(OFF) 상태로 전환되었습니다.');
      return;
    }
    sounds.playClick();
    setMasterPinInput('');
    setMasterPinError(null);
    setIsMasterPinModalOpen(true);
  }, [isMasterAdmin, showToast]);

  const handleMasterPinSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = masterPinInput.trim();
      if (!trimmed) {
        sounds.playWarning();
        setMasterPinError('마스터 운영자 비밀번호를 입력해 주세요.');
        return;
      }
      if (!verifyMasterAdminPin(trimmed)) {
        sounds.playWarning();
        setMasterPinError('마스터 운영자 비밀번호가 일치하지 않습니다.');
        return;
      }
      sounds.playChime();
      setMasterAdminModeActive(true);
      setIsMasterAdmin(true);
      setIsMasterPinModalOpen(false);
      setMasterPinInput('');
      setMasterPinError(null);
      showToast('👑 마스터 운영자 모드가 활성화되었습니다. 공식 및 개설 투표소를 즉시 관리할 수 있습니다.');
    },
    [masterPinInput, showToast]
  );

  // Unified Poll Management Request from Lobby Cards or In-Room Top HUD
  const handleRequestPollManage = useCallback(
    (targetPoll: PollStation) => {
      const resolved = resolveLatestPollForManage(targetPoll);
      const isOfficialTarget = Boolean(resolved.isOfficial) || isProtectedOfficialPoll(resolved);

      if (isMasterAdmin) {
        sounds.playClick();
        setVerifiedOperatorPin('');
        setPinPromptPoll(null);
        setOperatorPinInput('');
        setOperatorPinError(null);
        setEditingTargetPoll(resolved);
        return;
      }

      // Normal mode (Master OFF): Official 3 polling stations never expose or allow management
      if (isOfficialTarget) {
        return;
      }

      sounds.playClick();
      setOperatorPinInput('');
      setOperatorPinError(null);
      setPinPromptPoll(resolved);
    },
    [isMasterAdmin, resolveLatestPollForManage]
  );

  const handleOperatorPinSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!pinPromptPoll) return;
      const trimmedPin = operatorPinInput.trim();
      if (!trimmedPin) {
        sounds.playWarning();
        setOperatorPinError('4자리 관리 비밀번호를 입력해 주세요.');
        return;
      }
      if (!verifyPollOperatorPin(trimmedPin, pinPromptPoll)) {
        sounds.playWarning();
        setOperatorPinError('관리 비밀번호가 일치하지 않습니다.');
        return;
      }

      sounds.playClick();
      unlockPollAdminSession(pinPromptPoll.id);
      const resolved = resolveLatestPollForManage(pinPromptPoll);
      setVerifiedOperatorPin(trimmedPin);
      setPinPromptPoll(null);
      setOperatorPinInput('');
      setOperatorPinError(null);
      setEditingTargetPoll(resolved);
    },
    [operatorPinInput, pinPromptPoll, resolveLatestPollForManage]
  );

  // Immediately close a poll (user-created polls with operator PIN, or official polls when Master Admin explicitly requests)
  const handleClosePollNow = useCallback(
    async (targetPoll?: PollStation, adminPinOverride?: string) => {
      const pollToClose = targetPoll || currentPollRef.current;

      if (!isMasterAdmin && isProtectedOfficialPoll(pollToClose)) {
        sounds.playWarning();
        showToast('기본 공식 투표소는 마스터 운영자 모드에서만 마감 설정을 변경할 수 있습니다.');
        return;
      }

      const pinToUse = (adminPinOverride ?? verifiedOperatorPin).trim();
      const isPinValid = verifyPollOperatorPin(pinToUse, pollToClose);
      if (!isMasterAdmin && !isPinValid && !isPollOwnerOrAdmin(pollToClose, authUserId)) {
        sounds.playWarning();
        showToast('운영자 관리 비밀번호 인증 후 투표를 마감할 수 있습니다.');
        return;
      }

      if (isMasterAdmin) {
        unlockPollAdminSession(pollToClose.id);
      }

      const res = await closePollNow(pollToClose.id, pollToClose, {
        adminPin: pinToUse || pollToClose.adminPin || undefined,
      });
      if (!res.success) {
        sounds.playWarning();
        showToast(res.error || '투표 마감 권한이 없습니다.');
        return;
      }

      setAllPolls((prev) =>
        prev.map((p) =>
          p.id === pollToClose.id ? { ...p, isPermanent: false, expiresAt: res.expiresAt } : p
        )
      );
      if (pollToClose.id === currentPollRef.current.id) {
        setCurrentPoll((prev) => {
          const next = { ...prev, isPermanent: false, expiresAt: res.expiresAt };
          currentPollRef.current = next;
          return next;
        });
        setIsSignatureOpen(false);
        setIsBallotPaperOpen(false);
      }
      setEditingTargetPoll((prev) =>
        prev && prev.id === pollToClose.id
          ? { ...prev, isPermanent: false, expiresAt: res.expiresAt }
          : prev
      );
      setLobbyResultsPoll((prev) =>
        prev && prev.poll.id === pollToClose.id
          ? { ...prev, poll: { ...prev.poll, isPermanent: false, expiresAt: res.expiresAt } }
          : prev
      );
      setNowTs(Date.now());
      sounds.playChime();
      showToast(`🏁 [${pollToClose.title}] 투표가 마감되어 개표가 확정되었습니다!`);
    },
    [showToast, authUserId, verifiedOperatorPin, isMasterAdmin]
  );

  // Alias for digital certificate modal visibility
  const setShowCertificate = setIsCertificateOpen;

  // 3. 투표함(Zone 3)에 용지를 넣는 handleCastBallot 함수
  const handleCastBallot = useCallback(async () => {
    if (isPollExpired(currentPoll)) {
      sounds.playWarning();
      showToast('🏁 투표가 마감되어 더 이상 투표할 수 없습니다. 4번 개표 전광판에서 최종 결과를 확인하세요!');
      return;
    }

    if (isCastingRef.current || hasVotedRef.current) {
      if (hasVotedRef.current) {
        showToast('이미 소중한 한 표를 행사하셨습니다. 4번 개표 전광판을 확인하세요!');
      }
      return;
    }

    if (!userVoteId) {
      showToast('기표된 후보 정보가 없습니다. 2번 기표소에서 기표를 완료해주세요!');
      return;
    }

    isCastingRef.current = true;
    const selectedCandidate = candidates.find((c) => c.id === userVoteId) || { id: userVoteId };

    // Strict DB vote recording via castVote(currentPoll.id, selectedCandidate.id, currentPoll)
    const res = await castVote(currentPoll.id, selectedCandidate.id, currentPoll);

    // Block only on genuine DB write error (never show certificate if DB failed)
    if (!res.success) {
      isCastingRef.current = false;
      sounds.playWarning();
      const msg = res.message || '투표 저장에 실패했습니다. 잠시 후 다시 시도해주세요.';
      showToast(msg);
      return;
    }

    // Immediately reflect fresh DB tallies returned by castVote across HUD, 3D billboard, ResultsModal & Lobby
    const freshCandidates = res.tallies
      ? candidates.map((c) => ({
          ...c,
          votes: res.tallies![c.id] !== undefined ? res.tallies![c.id] : c.votes,
        }))
      : candidates;

    if (res.tallies) {
      setCandidates(freshCandidates);
      setCurrentPoll((prev) =>
        prev.id === currentPoll.id ? { ...prev, candidates: freshCandidates } : prev
      );
      setAllPolls((prev) =>
        prev.map((p) => (p.id === currentPoll.id ? { ...p, candidates: freshCandidates } : p))
      );
      if (currentPoll.isOfficial) {
        setOfficialChannelState(buildOfficialChannelState(freshCandidates, onlineCountRef.current));
      }
    }

    const latestTotal = freshCandidates.reduce((s, c) => s + c.votes, 0);
    const latestChannelIdx = computeOfficialStationNumber(latestTotal, onlineCountRef.current);

    // DB write succeeded: play drop sound & animation, then show certificate & refresh DB tallies
    sounds.playDropSound();
    isDroppingBallotRef.current = true;
    ballotDropProgressRef.current = 0;

    setTimeout(() => {
      isCastingRef.current = false;
      // Celebratory Confetti & Victory Chime
      sounds.playChime();
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#0284c7', '#16a34a', '#dc2626', '#f59e0b', '#8b5cf6'],
      });

      hasVotedRef.current = true;
      votedOptionIdRef.current = selectedCandidate.id;
      setHasVoted(true);
      setVotedOptionId(selectedCandidate.id);
      setHasBallot(false);
      setHasStamped(false);
      setUserVoteId(null);
      setCurrentStep(4);
      const now = new Date();
      const timeStr = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${String(
        now.getHours()
      ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setVoteTimestamp(timeStr);
      setHasSavedCert(true);
      saveLocalVoteCertificateRecord(currentPoll.id, {
        optionId: selectedCandidate.id,
        timestamp: timeStr,
        pollTitle: currentPoll.title,
        nickname,
      });

      // Refresh authoritative candidate tallies strictly from Supabase DB
      syncTalliesFromDB(currentPoll, freshCandidates);

      const isAfterCloseSealed =
        normalizeResultVisibility(currentPoll.resultVisibility) === 'after_close' &&
        !isPollClosedForBoard;
      showToast(
        isAfterCloseSealed
          ? '투표함에 투표용지가 투입되었습니다! 개표 결과는 투표 마감 후 공개됩니다.'
          : currentPoll.isOfficial
          ? `투표용지가 투입되었습니다! (제${latestChannelIdx}투표소에 기록됨) 4번 개표 전광판을 확인하세요.`
          : '투표함에 투표용지가 투입되었습니다! 4번 개표 전광판에서 실시간 결과를 확인하세요.'
      );

      // 확인증 모달(setShowCertificate) 표시
      setTimeout(() => {
        setShowCertificate(true);
      }, 600);

      // Broadcast vote_cast toast notification to other peers in room
      if (roomHandleRef.current) {
        roomHandleRef.current.broadcastVote(nickname, selectedCandidate.id);
      }
    }, 850);
  }, [
    currentPoll,
    userVoteId,
    candidates,
    showToast,
    setShowCertificate,
    nickname,
    syncTalliesFromDB,
    isPollClosedForBoard,
  ]);

  // Handle Station Interaction (Blocks duplicate ballot issuance at Zone 1 and direct booth/box access when already voted)
  const handleInteract = useCallback(async () => {
    if (!isActiveInRoom) return;

    if (activeZoneNear === 'exit') {
      sounds.playClick();
      setIsExitModalOpen(true);
      return;
    }

    // 1. Closed Poll Handling: at Zone 1 (desk), never open SignatureModal — notify & open final ResultsModal directly
    if (isCurrentPollClosed) {
      if (activeZoneNear === 'desk') {
        sounds.playClick();
        setIsSignatureOpen(false);
        showToast('투표가 마감되어 투표용지를 교부할 수 없습니다.');
        setIsResultsOpen(true);
      } else if (activeZoneNear === 'billboard') {
        sounds.playClick();
        setIsResultsOpen(true);
      } else if (activeZoneNear) {
        sounds.playClick();
        showToast(
          '🏁 투표가 마감되어 개표 참관 모드로 운영 중입니다. 4번 개표 전광판에서 최종 결과를 확인하세요!'
        );
      }
      return;
    }

    if (activeZoneNear === 'billboard') {
      sounds.playClick();
      setIsResultsOpen(true);
      return;
    }

    // 2. Zone 1 (Identity Verification & Ballot Issuance Desk): check voter roll BEFORE opening signature modal
    if (activeZoneNear === 'desk') {
      if (hasVoted || hasVotedRef.current) {
        sounds.playClick();
        setIsSignatureOpen(false);
        setAlreadyVotedModalZone('desk');
        return;
      }

      if (isCheckingVoterRollRef.current) return;
      isCheckingVoterRollRef.current = true;
      const pollIdAtCheck = currentPollRef.current.id;
      let latestStatus: {
        hasVoted: boolean;
        optionId?: string;
        timestamp?: string;
        hasSavedCertificate?: boolean;
      } = { hasVoted: false };
      try {
        latestStatus = await checkMyVoteStatus(pollIdAtCheck);
      } finally {
        isCheckingVoterRollRef.current = false;
      }
      if (currentPollRef.current.id !== pollIdAtCheck) return;

      if (latestStatus.hasVoted) {
        applyResolvedMyVoteStatus(pollIdAtCheck, latestStatus);
        sounds.playClick();
        setAlreadyVotedModalZone('desk');
        return;
      }

      if (isCapacityReached) {
        sounds.playClick();
        showToast(
          `[정원 마감] 본 투표소는 최대 정원(${maxCapacity}명)에 도달하여 마감되었습니다. 4번 개표 전광판에서 최종 결과를 확인하세요!`
        );
        return;
      }

      if (!hasBallot) {
        sounds.playClick();
        setIsSignatureOpen(true);
      } else {
        showToast('이미 본인 확인 및 투표용지 교부를 마쳤습니다. 2번 기표소로 이동하세요!');
      }
      return;
    }

    // 3. Zone 2 (Voting Booth) & Zone 3 (Ballot Box): block duplicate voting even if approached directly without Zone 1
    if (activeZoneNear === 'booth' || activeZoneNear === 'box') {
      if (hasVoted || hasVotedRef.current) {
        sounds.playClick();
        setIsSignatureOpen(false);
        setIsBallotPaperOpen(false);
        setAlreadyVotedModalZone(activeZoneNear);
        return;
      }

      if (!hasBallot) {
        if (isCheckingVoterRollRef.current) return;
        isCheckingVoterRollRef.current = true;
        const pollIdAtCheck = currentPollRef.current.id;
        let latestStatus: {
          hasVoted: boolean;
          optionId?: string;
          timestamp?: string;
          hasSavedCertificate?: boolean;
        } = { hasVoted: false };
        try {
          latestStatus = await checkMyVoteStatus(pollIdAtCheck);
        } finally {
          isCheckingVoterRollRef.current = false;
        }
        if (currentPollRef.current.id !== pollIdAtCheck) return;

        if (latestStatus.hasVoted) {
          applyResolvedMyVoteStatus(pollIdAtCheck, latestStatus);
          sounds.playClick();
          setAlreadyVotedModalZone(activeZoneNear);
          return;
        }
      }

      if (isCapacityReached) {
        sounds.playClick();
        showToast(
          `[정원 마감] 본 투표소는 최대 정원(${maxCapacity}명)에 도달하여 마감되었습니다. 4번 개표 전광판에서 최종 결과를 확인하세요!`
        );
        return;
      }

      if (activeZoneNear === 'booth') {
        if (!hasBallot) {
          showToast('먼저 1번 교부대에서 본인 확인 후 투표용지를 수령해주세요!');
        } else if (!hasStamped) {
          sounds.playClick();
          setIsBallotPaperOpen(true);
        } else {
          showToast('이미 기표를 완료하였습니다. 3번 투표함에 접은 투표용지를 넣어주세요!');
        }
      } else {
        if (!hasBallot) {
          showToast('먼저 1번 교부대에서 본인 확인 후 투표를 진행해주세요!');
        } else if (!hasStamped) {
          showToast('먼저 2번 기표소에서 비밀투표 후 투표용지를 접어와주세요!');
        } else {
          handleCastBallot();
        }
      }
    }
  }, [
    isActiveInRoom,
    activeZoneNear,
    isCurrentPollClosed,
    hasBallot,
    hasStamped,
    hasVoted,
    isCapacityReached,
    maxCapacity,
    showToast,
    handleCastBallot,
    applyResolvedMyVoteStatus,
  ]);

  // Keyboard input listeners (Movement + Camera Q/E, +/-, R shortcuts; strictly blocked when typing or in modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. If currently typing inside any input, textarea, select, contenteditable, poster paste zone, modifier combo (Ctrl+V/Cmd+V), or modal is active, do NOT intercept
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        isEditableInputFocused(e.target) ||
        !canControl3DRef.current
      ) {
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }

      const lower = e.key.toLowerCase();
      keysPressed.current[lower] = true;

      if (e.key === ' ' || e.key === 'Spacebar') {
        handleInteract();
      } else if (lower === 'r' && !e.repeat) {
        sounds.playClick();
        handleCameraReset();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      keysPressed.current[lower] = false;
    };

    const handleWindowBlur = () => {
      keysPressed.current = {};
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [handleInteract, handleCameraReset]);

  // Three.js Scene Setup & Render Loop (Initialized ONCE on mount to prevent light duplication)
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    // Detect software WebGL guard
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 1. Renderer Setup (Calibrated ToneMapping to avoid washed-out whiteout)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    container.appendChild(renderer.domElement);

    // 2. Scene Setup (Warm sunlit clay diorama backdrop or boutique cinema night backdrop)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isCinemaThemeRef.current ? '#161824' : 0xe6ddd0);
    sceneRef.current = scene;

    // Room Environment at gentle intensity so matte clay keeps rich pastel saturation
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment()).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.35;
    pmremGenerator.dispose();

    // 3. Camera Setup (Quarter-view / Isometric angle — exact coordinates preserved)
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    // Initial isometric vantage
    camera.position.set(-10.5, 8.2, 8.5);
    camera.lookAt(-6.0, 0.8, -0.5);
    cameraRef.current = camera;

    // 4. Calibrated Lighting Rig (Cozy warm daylight for 'classic' or boutique theater spotlighting for 'cinema', zero dark blackout / zero whiteout)
    const hemiLight = new THREE.HemisphereLight(
      isCinemaThemeRef.current ? 0xffeedb : 0xfff7eb,
      isCinemaThemeRef.current ? 0x3a2e39 : 0xe8d5c0,
      isCinemaThemeRef.current ? 0.8 : 0.85
    );
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const dirLight = new THREE.DirectionalLight(
      isCinemaThemeRef.current ? 0xfff0d6 : 0xfff1dc,
      isCinemaThemeRef.current ? 1.0 : 0.95
    );
    dirLight.position.set(11, 15, 11);
    dirLight.castShadow = !isSoftwareGl;
    dirLight.shadow.mapSize.width = isSoftwareGl ? 1024 : 2048;
    dirLight.shadow.mapSize.height = isSoftwareGl ? 1024 : 2048;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 42;
    dirLight.shadow.camera.left = -15;
    dirLight.shadow.camera.right = 15;
    dirLight.shadow.camera.top = 15;
    dirLight.shadow.camera.bottom = -15;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.02;
    dirLight.shadow.radius = 3.5;
    scene.add(dirLight);
    dirLightRef.current = dirLight;

    // 5. Build Polling Station Architecture
    const envResult = buildPollingStationEnvironment();
    envResult.setCinemaTheme(isCinemaThemeRef.current);
    envResult.setWinterTheme(isWinterThemeRef.current);
    scene.add(envResult.sceneGroup);
    envResultRef.current = envResult;

    // 6. Spawn Procedural Player Avatar at Entrance (hidden until user clicks an avatar in the floating popup)
    const playerAvatar = createProceduralAvatar(avatarType, undefined, outfitThemeRef.current);
    playerAvatar.group.position.set(spawnPos.x, 0, spawnPos.z);
    playerAvatar.lookAtAngle(Math.PI); // Facing towards verification desk (-Z)
    playerAvatar.group.visible = isAvatarSpawnedRef.current;
    syncLocalPlayerNameTag(playerAvatar, nicknameRef.current);
    scene.add(playerAvatar.group);
    playerRef.current = playerAvatar;

    // 7. Spawn Verification Desk NPC Officer (Directly behind the desk at X=-6.5, Z=-5.2, facing +Z)
    const npcAvatar = createProceduralAvatar('npc', undefined, outfitThemeRef.current);
    npcAvatar.group.position.set(-6.5, 0, -5.2);
    npcAvatar.lookAtAngle(0);
    scene.add(npcAvatar.group);
    npcRef.current = npcAvatar;

    // 8. Dedicated 3D Folded Ballot Mesh for Drop Animation (Positioned right above ballot box slot at 5.5, -4.5)
    const ballotGeo = new THREE.BoxGeometry(0.32, 0.02, 0.22);
    const ballotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
    });
    const ballotDropMesh = new THREE.Mesh(ballotGeo, ballotMat);
    ballotDropMesh.visible = false;
    ballotDropMesh.position.set(5.5, 1.95, -4.5);
    scene.add(ballotDropMesh);
    ballotDropMeshRef.current = ballotDropMesh;

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const width = container.clientWidth;
      const height = container.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', handleResize);

    // ========================================================
    // PC Mouse/Wheel & Mobile Multi-Touch Free Camera Input
    // Strictly bound to renderer.domElement so VirtualJoystick & UI overlays never conflict
    // ========================================================
    const domEl = renderer.domElement;
    domEl.style.touchAction = 'none';

    const applyPanScreenDelta = (dxPx: number, dyPx: number) => {
      const cam = cameraStateRef.current;
      const sinAz = Math.sin(cam.currentAzimuth);
      const cosAz = Math.cos(cam.currentAzimuth);
      // Camera horizontal right & forward vectors on XZ floor plane
      const rightX = cosAz;
      const rightZ = -sinAz;
      const fwdX = -sinAz;
      const fwdZ = -cosAz;

      const rightScale = cam.currentDistance * 0.00175;
      const fwdScale = rightScale / Math.max(0.42, Math.sin(cam.currentPolar));

      const worldDx = -rightX * dxPx * rightScale + fwdX * dyPx * fwdScale;
      const worldDz = -rightZ * dxPx * rightScale + fwdZ * dyPx * fwdScale;

      const anchorX = playerRef.current ? playerRef.current.group.position.x + 0.35 : 0;
      const anchorZ = playerRef.current ? playerRef.current.group.position.z - 0.35 : 0;

      const nextWorldX = THREE.MathUtils.clamp(
        anchorX + cam.targetPanOffset.x + worldDx,
        -CAM_PAN_BOUND_X,
        CAM_PAN_BOUND_X
      );
      const nextWorldZ = THREE.MathUtils.clamp(
        anchorZ + cam.targetPanOffset.z + worldDz,
        -CAM_PAN_BOUND_Z,
        CAM_PAN_BOUND_Z
      );

      cam.targetPanOffset.x = nextWorldX - anchorX;
      cam.targetPanOffset.z = nextWorldZ - anchorZ;
    };

    // 1. PC Mouse Drag (Left = Orbit, Right or Shift+Left or Middle = Pan) & Wheel Zoom
    let mouseDragMode: 'none' | 'orbit' | 'pan' = 'none';
    let lastMouseX = 0;
    let lastMouseY = 0;

    const handleMouseDown = (e: MouseEvent) => {
      if (!canControl3DRef.current || e.target !== domEl) return;
      if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
        mouseDragMode = 'pan';
      } else if (e.button === 0) {
        mouseDragMode = 'orbit';
      } else {
        return;
      }
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (mouseDragMode === 'none') return;
      if (!canControl3DRef.current) {
        mouseDragMode = 'none';
        return;
      }
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;

      const cam = cameraStateRef.current;
      if (mouseDragMode === 'orbit') {
        cam.targetAzimuth -= dx * 0.0065;
        cam.targetPolar = THREE.MathUtils.clamp(
          cam.targetPolar + dy * 0.0055,
          CAM_MIN_POLAR,
          CAM_MAX_POLAR
        );
      } else if (mouseDragMode === 'pan') {
        applyPanScreenDelta(dx, dy);
      }
    };

    const handleMouseUp = () => {
      mouseDragMode = 'none';
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleWheel = (e: WheelEvent) => {
      if (!canControl3DRef.current) return;
      e.preventDefault();
      const normalizedDelta = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaY;
      const cam = cameraStateRef.current;
      cam.targetDistance = THREE.MathUtils.clamp(
        cam.targetDistance + normalizedDelta * 0.011,
        CAM_MIN_DISTANCE,
        CAM_MAX_DISTANCE
      );
    };

    // 2. Mobile Multi-Touch Isolation (Tracked strictly by touch.identifier starting on domEl)
    const activeCanvasTouches = new Map<number, { x: number; y: number }>();
    let prevPinchDist = 0;
    let prevMidX = 0;
    let prevMidY = 0;

    const syncTwoFingerMetrics = () => {
      const pts = Array.from(activeCanvasTouches.values());
      if (pts.length >= 2) {
        prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        prevMidX = (pts[0].x + pts[1].x) * 0.5;
        prevMidY = (pts[0].y + pts[1].y) * 0.5;
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!canControl3DRef.current) return;
      let addedCanvasTouch = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.target === domEl) {
          activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
          addedCanvasTouch = true;
        }
      }
      if (addedCanvasTouch) {
        e.preventDefault();
        if (activeCanvasTouches.size >= 2) {
          syncTwoFingerMetrics();
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (activeCanvasTouches.size === 0) return;
      if (!canControl3DRef.current) {
        activeCanvasTouches.clear();
        return;
      }

      let hasRelevantMove = false;
      const cam = cameraStateRef.current;

      if (activeCanvasTouches.size === 1) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = activeCanvasTouches.get(t.identifier);
          if (prev) {
            const dx = t.clientX - prev.x;
            const dy = t.clientY - prev.y;
            prev.x = t.clientX;
            prev.y = t.clientY;
            cam.targetAzimuth -= dx * 0.0075;
            cam.targetPolar = THREE.MathUtils.clamp(
              cam.targetPolar + dy * 0.0065,
              CAM_MIN_POLAR,
              CAM_MAX_POLAR
            );
            hasRelevantMove = true;
          }
        }
      } else {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = activeCanvasTouches.get(t.identifier);
          if (prev) {
            prev.x = t.clientX;
            prev.y = t.clientY;
            hasRelevantMove = true;
          }
        }
        if (hasRelevantMove) {
          const pts = Array.from(activeCanvasTouches.values());
          const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const newMidX = (pts[0].x + pts[1].x) * 0.5;
          const newMidY = (pts[0].y + pts[1].y) * 0.5;

          if (prevPinchDist > 12 && newDist > 12) {
            const scaleRatio = prevPinchDist / newDist;
            cam.targetDistance = THREE.MathUtils.clamp(
              cam.targetDistance * scaleRatio,
              CAM_MIN_DISTANCE,
              CAM_MAX_DISTANCE
            );
          }

          const midDx = newMidX - prevMidX;
          const midDy = newMidY - prevMidY;
          applyPanScreenDelta(midDx, midDy);

          prevPinchDist = newDist;
          prevMidX = newMidX;
          prevMidY = newMidY;
        }
      }

      if (hasRelevantMove) {
        e.preventDefault();
      }
    };

    const handleTouchEndOrCancel = (e: TouchEvent) => {
      let changed = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (activeCanvasTouches.delete(t.identifier)) {
          changed = true;
        }
      }
      if (changed) {
        // Re-sync remaining fingers so lifting 1 finger from pinch-zoom never snaps single-finger orbit
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          if (activeCanvasTouches.has(t.identifier)) {
            activeCanvasTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
          }
        }
        if (activeCanvasTouches.size >= 2) {
          syncTwoFingerMetrics();
        } else {
          prevPinchDist = 0;
        }
      }
    };

    domEl.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    domEl.addEventListener('contextmenu', handleContextMenu);
    domEl.addEventListener('wheel', handleWheel, { passive: false });
    domEl.addEventListener('touchstart', handleTouchStart, { passive: false });
    domEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    domEl.addEventListener('touchend', handleTouchEndOrCancel);
    domEl.addEventListener('touchcancel', handleTouchEndOrCancel);

    // Realistic Boundary Collision Check Helper aligned with actual furniture placements:
    // Room floor bounds: X [-9.8, 9.8], Z [-7.5, 7.5]
    // Desk block: X [-8.8, -4.2], Z [-5.6, -3.8]
    // Booths block: X [-2.2, 2.2], Z [-5.8, -4.2]
    // Ballot table: X [4.4, 6.6], Z [-5.4, -3.8]
    // Billboard: X [5.4, 8.8], Z [0.4, 2.6]
    const isWalkablePosition = (nx: number, nz: number): boolean => {
      const isInsideRoom = nx > -9.8 && nx < 9.8 && nz > -7.5 && nz < 7.5;
      if (!isInsideRoom) return false;
      const hitsDesk = nx > -8.8 && nx < -4.2 && nz > -5.6 && nz < -3.8;
      const hitsBooths = nx > -2.2 && nx < 2.2 && nz > -5.8 && nz < -4.2;
      const hitsBoxTable = nx > 4.4 && nx < 6.6 && nz > -5.4 && nz < -3.8;
      const hitsBillboard = nx > 5.4 && nx < 8.8 && nz > 0.4 && nz < 2.6;
      return !hitsDesk && !hitsBooths && !hitsBoxTable && !hitsBillboard;
    };

    // Animation & Input Render Loop
    const clock = new THREE.Clock();
    let frameId: number;

    const tick = () => {
      const delta = Math.min(clock.getDelta(), 0.1);
      const camState = cameraStateRef.current;
      const canControl = canControl3DRef.current && !isEditableInputFocused();
      const keys = keysPressed.current;

      // Keyboard Continuous Camera Controls (Q/E horizontal orbit, =/+ zoom in, -/_ zoom out)
      if (canControl) {
        if (keys['q']) {
          camState.targetAzimuth -= 1.85 * delta;
        }
        if (keys['e']) {
          camState.targetAzimuth += 1.85 * delta;
        }
        if (keys['='] || keys['+']) {
          camState.targetDistance = THREE.MathUtils.clamp(
            camState.targetDistance - 9.5 * delta,
            CAM_MIN_DISTANCE,
            CAM_MAX_DISTANCE
          );
        }
        if (keys['-'] || keys['_']) {
          camState.targetDistance = THREE.MathUtils.clamp(
            camState.targetDistance + 9.5 * delta,
            CAM_MIN_DISTANCE,
            CAM_MAX_DISTANCE
          );
        }
      }

      // Smooth Exponential Damping on Spherical Camera Coordinates
      camState.currentAzimuth = THREE.MathUtils.damp(
        camState.currentAzimuth,
        camState.targetAzimuth,
        10.5,
        delta
      );
      camState.currentPolar = THREE.MathUtils.damp(
        camState.currentPolar,
        camState.targetPolar,
        10.5,
        delta
      );
      camState.currentDistance = THREE.MathUtils.damp(
        camState.currentDistance,
        camState.targetDistance,
        10.5,
        delta
      );

      // Handle Character Movement (Camera-Relative Horizontal Azimuth Coordinates)
      const player = playerRef.current;
      if (player) {
        _playerDir.set(0, 0, 0);

        let inputRight = 0;
        let inputForward = 0;

        if (canControl) {
          if (keys['w'] || keys['arrowup']) inputForward += 1;
          if (keys['s'] || keys['arrowdown']) inputForward -= 1;
          if (keys['d'] || keys['arrowright']) inputRight += 1;
          if (keys['a'] || keys['arrowleft']) inputRight -= 1;

          // Virtual Joystick Input Mapping (Screen Space -> Camera-Relative Ground Plane)
          const joy = joystickVector.current;
          if (joy.x !== 0 || joy.y !== 0) {
            inputRight += joy.x;
            inputForward += -joy.y;
          }
        }

        if (inputRight !== 0 || inputForward !== 0) {
          const sinAz = Math.sin(camState.currentAzimuth);
          const cosAz = Math.cos(camState.currentAzimuth);
          const fwdX = -sinAz;
          const fwdZ = -cosAz;
          const rightX = cosAz;
          const rightZ = -sinAz;

          _playerDir.set(
            rightX * inputRight + fwdX * inputForward,
            0,
            rightZ * inputRight + fwdZ * inputForward
          );
        }

        const isMoving = _playerDir.lengthSq() > 0.001;
        isMovingRef.current = isMoving;
        const moveSpeed = 4.8;

        if (isMoving) {
          _playerDir.normalize();

          // Smoothly return any free-roam panOffset back to avatar center upon walking
          camState.targetPanOffset.x = THREE.MathUtils.damp(
            camState.targetPanOffset.x,
            0,
            7.5,
            delta
          );
          camState.targetPanOffset.z = THREE.MathUtils.damp(
            camState.targetPanOffset.z,
            0,
            7.5,
            delta
          );

          const stepX = _playerDir.x * moveSpeed * delta;
          const stepZ = _playerDir.z * moveSpeed * delta;
          const curX = player.group.position.x;
          const curZ = player.group.position.z;

          // Axis-independent sliding collision so diagonal camera-relative movement glides smoothly along walls & windows
          if (isWalkablePosition(curX + stepX, curZ + stepZ)) {
            player.group.position.x = curX + stepX;
            player.group.position.z = curZ + stepZ;
          } else if (isWalkablePosition(curX + stepX, curZ)) {
            player.group.position.x = curX + stepX;
          } else if (isWalkablePosition(curX, curZ + stepZ)) {
            player.group.position.z = curZ + stepZ;
          }

          const targetAngle = Math.atan2(_playerDir.x, _playerDir.z);
          player.lookAtAngle(targetAngle);

          // Footstep Audio
          sounds.playFootstep();
        }

        player.update(isMoving, delta, moveSpeed);

        // Compare actual 3D group coordinates (keyboard OR mobile joystick) & sync strictly via Broadcast player_state (80ms)
        const room = roomHandleRef.current;
        if (room) {
          const now = performance.now();
          const curX = player.group.position.x;
          const curZ = player.group.position.z;
          const curRot = player.group.rotation.y;

          if (Number.isFinite(curX) && Number.isFinite(curZ)) {
            const broadcastDist = Math.hypot(
              curX - lastBroadcastPosRef.current.x,
              curZ - lastBroadcastPosRef.current.z
            );
            const broadcastRotDiff = Math.abs(curRot - lastBroadcastPosRef.current.rotY);
            const hasBroadcastDelta = broadcastDist >= 0.01 || broadcastRotDiff >= 0.02;

            if (hasBroadcastDelta && now - lastBroadcastTimeRef.current >= 80) {
              lastBroadcastTimeRef.current = now;
              lastBroadcastPosRef.current = { x: curX, z: curZ, rotY: curRot };
              room.sendPlayerState({
                nickname: nicknameRef.current,
                avatarType: avatarTypeRef.current,
                x: curX,
                z: curZ,
                rotY: curRot,
                isMoving,
              });
              lastSentMovingRef.current = true;
            }

            if (!isMoving && lastSentMovingRef.current) {
              lastSentMovingRef.current = false;
              lastBroadcastTimeRef.current = now;
              lastBroadcastPosRef.current = { x: curX, z: curZ, rotY: curRot };
              room.sendPlayerState({
                nickname: nicknameRef.current,
                avatarType: avatarTypeRef.current,
                x: curX,
                z: curZ,
                rotY: curRot,
                isMoving: false,
              });
            }
          }
        }

        // Smooth Spherical Orbit + Pan Camera Tracking around Avatar Focus
        const desiredBaseX = player.group.position.x + 0.35;
        const desiredBaseY = player.group.position.y + CAM_FOCUS_HEIGHT;
        const desiredBaseZ = player.group.position.z - 0.35;

        camState.baseFocus.x = THREE.MathUtils.damp(camState.baseFocus.x, desiredBaseX, 8.5, delta);
        camState.baseFocus.y = THREE.MathUtils.damp(camState.baseFocus.y, desiredBaseY, 8.5, delta);
        camState.baseFocus.z = THREE.MathUtils.damp(camState.baseFocus.z, desiredBaseZ, 8.5, delta);

        camState.currentPanOffset.x = THREE.MathUtils.damp(
          camState.currentPanOffset.x,
          camState.targetPanOffset.x,
          10.0,
          delta
        );
        camState.currentPanOffset.z = THREE.MathUtils.damp(
          camState.currentPanOffset.z,
          camState.targetPanOffset.z,
          10.0,
          delta
        );

        _camFocusWorld.set(
          THREE.MathUtils.clamp(
            camState.baseFocus.x + camState.currentPanOffset.x,
            -CAM_PAN_BOUND_X,
            CAM_PAN_BOUND_X
          ),
          camState.baseFocus.y,
          THREE.MathUtils.clamp(
            camState.baseFocus.z + camState.currentPanOffset.z,
            -CAM_PAN_BOUND_Z,
            CAM_PAN_BOUND_Z
          )
        );

        const horizDist = Math.cos(camState.currentPolar) * camState.currentDistance;
        const vertHeight = Math.sin(camState.currentPolar) * camState.currentDistance;

        camera.position.set(
          _camFocusWorld.x + Math.sin(camState.currentAzimuth) * horizDist,
          Math.max(0.45, _camFocusWorld.y + vertHeight),
          _camFocusWorld.z + Math.cos(camState.currentAzimuth) * horizDist
        );
        camera.lookAt(_camFocusWorld);

        // Update Smart Wall Cutaway Occlusion when camera orbits behind exterior walls
        envResultRef.current?.updateWallCutaway(camera.position, _camFocusWorld, delta);

        // Update 3D-to-2D Projected Avatar Anchor Chip (shown when panned away; strictly hidden if behind camera z > 1)
        const avatarBadgeEl = pannedAvatarBadgeRef.current;
        if (avatarBadgeEl) {
          const panDistSq =
            camState.currentPanOffset.x * camState.currentPanOffset.x +
            camState.currentPanOffset.z * camState.currentPanOffset.z;
          if (panDistSq > 4.2 && canControl3DRef.current) {
            _projectedAvatarPos.set(
              player.group.position.x,
              player.group.position.y + 2.35,
              player.group.position.z
            );
            _projectedAvatarPos.project(camera);

            // Behind-camera clipping guard: hide immediately whenever projected NDC z > 1 (or outside frustum depth)
            if (_projectedAvatarPos.z > 1 || _projectedAvatarPos.z < -1) {
              avatarBadgeEl.style.display = 'none';
            } else {
              const screenX = (_projectedAvatarPos.x * 0.5 + 0.5) * container.clientWidth;
              const screenY = (-_projectedAvatarPos.y * 0.5 + 0.5) * container.clientHeight;
              if (
                screenX < -60 ||
                screenX > container.clientWidth + 60 ||
                screenY < -40 ||
                screenY > container.clientHeight + 40
              ) {
                avatarBadgeEl.style.display = 'none';
              } else {
                avatarBadgeEl.style.display = 'inline-flex';
                avatarBadgeEl.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -100%)`;
              }
            }
          } else {
            avatarBadgeEl.style.display = 'none';
          }
        }

        // Enforce visibility & smooth bouncy pop-in scale animation (0.2 -> 1.0 on spawn, 0.3 -> 1.0 over 0.25s on live change)
        player.group.visible = isAvatarSpawnedRef.current;
        if (avatarSpawnAnimRef.current.active && isAvatarSpawnedRef.current) {
          avatarSpawnAnimRef.current.elapsed += delta;
          const duration = avatarSpawnAnimRef.current.duration || 0.25;
          const fromScale = avatarSpawnAnimRef.current.fromScale ?? 0.3;
          const t = Math.min(1, avatarSpawnAnimRef.current.elapsed / duration);
          // Clay easeOutBack pop curve (fromScale -> gentle ~1.06 bounce -> 1.0)
          const c1 = 1.65;
          const c3 = c1 + 1;
          const eased = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
          const s = fromScale + (1 - fromScale) * eased;
          player.group.scale.setScalar(Math.max(fromScale, s));
          if (t >= 1) {
            player.group.scale.setScalar(1);
            avatarSpawnAnimRef.current.active = false;
          }
        }

        // 100% Exact Proximity Detection referencing environment.ts stationLocations (only after avatar is spawned)
        if (isAvatarSpawnedRef.current) {
          const pos = player.group.position;
          const locations = envResultRef.current?.stationLocations || [
            { zone: 'desk', position: new THREE.Vector3(-6.5, 0, -3.2) },
            { zone: 'booth', position: new THREE.Vector3(0.0, 0, -3.6) },
            { zone: 'box', position: new THREE.Vector3(5.5, 0, -3.3) },
            { zone: 'billboard', position: new THREE.Vector3(6.2, 0, 1.8) },
            { zone: 'exit', position: new THREE.Vector3(8.5, 0, 4.3) },
          ];

          let nearestZone: StationZone | null = null;
          let minDistance = 1.9; // 1.9m interaction radius

          for (const loc of locations) {
            const d = Math.hypot(pos.x - loc.position.x, pos.z - loc.position.z);
            if (d < minDistance) {
              minDistance = d;
              nearestZone = loc.zone;
            }
          }
          setActiveZoneNear(nearestZone);

          // Trigger Exit Modal when touching the Exit glass door (X = 8.5, Z = 5.5)
          const distToExitDoor = Math.hypot(pos.x - 8.5, pos.z - 5.5);
          if (distToExitDoor < 1.15 && !hasTouchedExitRef.current && !isExitModalOpenRef.current) {
            hasTouchedExitRef.current = true;
            sounds.playClick();
            setIsExitModalOpen(true);
          } else if (distToExitDoor > 1.6) {
            hasTouchedExitRef.current = false;
          }
        }
      }

      // Update Remote Players' 3D Avatars (Smooth lerp(0.22) interpolation + walk animation + live swap pop)
      for (const entry of remoteAvatarsRef.current.values()) {
        if (!Number.isFinite(entry.targetX) || !Number.isFinite(entry.targetZ)) {
          continue;
        }

        if (entry.popAnimElapsed !== undefined) {
          entry.popAnimElapsed += delta;
          const rt = Math.min(1, entry.popAnimElapsed / 0.25);
          const rc1 = 1.65;
          const rc3 = rc1 + 1;
          const reased = 1 + rc3 * Math.pow(rt - 1, 3) + rc1 * Math.pow(rt - 1, 2);
          entry.controller.group.scale.setScalar(Math.max(0.3, 0.3 + 0.7 * reased));
          if (rt >= 1) {
            entry.controller.group.scale.setScalar(1);
            entry.popAnimElapsed = undefined;
          }
        }

        const dist = Math.hypot(
          entry.targetX - entry.controller.group.position.x,
          entry.targetZ - entry.controller.group.position.z
        );

        entry.controller.group.position.x = THREE.MathUtils.lerp(
          entry.controller.group.position.x,
          entry.targetX,
          0.22
        );
        entry.controller.group.position.z = THREE.MathUtils.lerp(
          entry.controller.group.position.z,
          entry.targetZ,
          0.22
        );

        if (Number.isFinite(entry.targetRotY)) {
          const curAngle = entry.controller.group.rotation.y;
          let diff = entry.targetRotY - curAngle;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          entry.controller.lookAtAngle(curAngle + diff * 0.22);
        }

        const isRemoteMoving = dist >= 0.03 || Boolean(entry.isMoving);
        entry.controller.update(isRemoteMoving, delta, 4.8);
      }

      // NPC Officer subtle idle breathing/head turning
      if (npcRef.current) {
        npcRef.current.update(false, delta, 0);
      }

      // Ballot Drop into Slot Animation (Falls straight into ballot box slot at 5.5, -4.5)
      if (isDroppingBallotRef.current && ballotDropMeshRef.current) {
        ballotDropProgressRef.current += delta * 1.8;
        const p = Math.min(1, ballotDropProgressRef.current);

        const startY = 1.95;
        const endY = 1.50;
        const currentY = THREE.MathUtils.lerp(startY, endY, p);

        ballotDropMeshRef.current.visible = true;
        ballotDropMeshRef.current.position.set(5.5, currentY, -4.5);
        ballotDropMeshRef.current.rotation.y = p * Math.PI * 2;
        ballotDropMeshRef.current.rotation.x = Math.sin(p * Math.PI) * 0.2;

        if (p >= 1) {
          isDroppingBallotRef.current = false;
          ballotDropMeshRef.current.visible = false;
        }
      }

      // Animate seasonal environment effects (e.g., falling snow outside winter windows & fairy lights)
      envResultRef.current?.update(delta);

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      domEl.removeEventListener('contextmenu', handleContextMenu);
      domEl.removeEventListener('wheel', handleWheel);
      domEl.removeEventListener('touchstart', handleTouchStart);
      domEl.removeEventListener('touchmove', handleTouchMove);
      domEl.removeEventListener('touchend', handleTouchEndOrCancel);
      domEl.removeEventListener('touchcancel', handleTouchEndOrCancel);
      scene.remove(hemiLight, dirLight);
      envTexture.dispose();
      if (playerNameTagRef.current) {
        if (playerNameTagRef.current.sprite.parent) {
          playerNameTagRef.current.sprite.parent.remove(playerNameTagRef.current.sprite);
        }
        disposeNameTagSprite(playerNameTagRef.current.sprite);
        playerNameTagRef.current = null;
      }
      playerRef.current?.dispose();
      npcRef.current?.dispose();
      for (const item of remoteAvatarsRef.current.values()) {
        item.controller.group.remove(item.nameTag);
        disposeNameTagSprite(item.nameTag);
        if (sceneRef.current) {
          sceneRef.current.remove(item.controller.group);
        }
        item.controller.dispose();
      }
      remoteAvatarsRef.current.clear();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      hemiLightRef.current = null;
      dirLightRef.current = null;
      playerRef.current = null;
      npcRef.current = null;
      envResultRef.current = null;
    };
  }, []); // Run ONCE on mount

  // Update Avatar Model when avatarType changes without tearing down the scene/lights
  useEffect(() => {
    if (sceneRef.current && playerRef.current) {
      if (playerRef.current.type === avatarType) {
        syncLocalPlayerNameTag(playerRef.current, nicknameRef.current);
        return;
      }
      const oldPos = playerRef.current.group.position.clone();
      const oldRot = playerRef.current.group.rotation.y;
      if (playerNameTagRef.current?.sprite.parent === playerRef.current.group) {
        playerRef.current.group.remove(playerNameTagRef.current.sprite);
      }
      sceneRef.current.remove(playerRef.current.group);
      playerRef.current.dispose();

      const newAvatar = createProceduralAvatar(avatarType, undefined, outfitThemeRef.current);
      newAvatar.group.position.copy(oldPos);
      newAvatar.lookAtAngle(oldRot);
      newAvatar.group.visible = isAvatarSpawnedRef.current;
      if (avatarSpawnAnimRef.current.active && isAvatarSpawnedRef.current) {
        newAvatar.group.scale.setScalar(avatarSpawnAnimRef.current.fromScale ?? 0.2);
      }
      syncLocalPlayerNameTag(newAvatar, nicknameRef.current);
      sceneRef.current.add(newAvatar.group);
      playerRef.current = newAvatar;
    }
  }, [avatarType, syncLocalPlayerNameTag]);

  // Normalize official preset poll metadata while prioritizing DB/edited title, description, theme, and candidate photos
  const normalizeTargetPoll = useCallback((selectedPoll: PollStation): PollStation => {
    const presetMatch = PRESET_POLLS.find((p) => p.id === selectedPoll.id);
    if (!presetMatch) {
      return {
        ...selectedPoll,
        theme: normalizePollTheme(selectedPoll.theme, selectedPoll.id),
      };
    }
    const hasSelectedCandidates =
      Array.isArray(selectedPoll.candidates) && selectedPoll.candidates.length > 0;
    const resolvedPerm =
      typeof selectedPoll.isPermanent === 'boolean'
        ? selectedPoll.isPermanent
        : isPollPermanent(selectedPoll);
    return {
      ...presetMatch,
      ...selectedPoll,
      isOfficial: true,
      theme: normalizePollTheme(selectedPoll.theme ?? presetMatch.theme, selectedPoll.id),
      isPermanent: resolvedPerm,
      expiresAt: resolvedPerm
        ? undefined
        : selectedPoll.expiresAt ?? presetMatch.expiresAt,
      candidates: hasSelectedCandidates ? selectedPoll.candidates : presetMatch.candidates,
    };
  }, []);

  // Unified Invite Link Copy (Lobby Cards, Avatar Entry Screen, and 3D Top HUD)
  const handleCopyPollInviteLink = useCallback(
    (targetPoll: PollStation) => {
      try {
        const basePath = window.location.pathname || '/';
        const url = new URL(window.location.origin + basePath);
        url.searchParams.set('poll', targetPoll.id);
        const linkText = url.toString();

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(linkText).catch(() => {
            const ta = document.createElement('textarea');
            ta.value = linkText;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
          });
        } else {
          const ta = document.createElement('textarea');
          ta.value = linkText;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
      } catch {
        // ignore clipboard failure
      }

      const isPrivate =
        targetPoll.category === 'private' || Boolean(targetPoll.accessCode?.trim());
      if (isPrivate) {
        showToast('비공개 투표소입니다. 초대 링크와 함께 입장 코드 4자리도 전달해 주세요.');
      } else {
        showToast('초대 링크가 복사되었습니다! 링크를 열면 이 투표소로 바로 연결됩니다.');
      }
    },
    [showToast]
  );

  // Return cleanly to the full Polling Station Lobby ('lobby') and despawn local avatar
  const handleReturnToLobby = useCallback(() => {
    setIsSignatureOpen(false);
    setIsBallotPaperOpen(false);
    setIsResultsOpen(false);
    setIsCertificateOpen(false);
    setIsExitModalOpen(false);
    setAlreadyVotedModalZone(null);
    setIsChangingAvatar(false);
    setPinPromptPoll(null);
    setOperatorPinInput('');
    setOperatorPinError(null);
    setVerifiedOperatorPin('');
    setEditingTargetPoll(null);
    setLobbyResultsPoll(null);
    setActiveZoneNear(null);
    isAvatarSpawnedRef.current = false;
    avatarSpawnAnimRef.current = { active: false, elapsed: 0, duration: 0.26, fromScale: 0.2 };
    setIsAvatarSpawned(false);
    if (playerRef.current) {
      playerRef.current.group.visible = false;
      playerRef.current.group.scale.setScalar(1);
    }
    if (pannedAvatarBadgeRef.current) {
      pannedAvatarBadgeRef.current.style.display = 'none';
    }
    setEntryStage('lobby');
  }, []);

  const handleDeleteTargetPoll = useCallback(
    async (pollArg?: PollStation) => {
      const targetPoll = pollArg || editingTargetPoll || currentPollRef.current;
      if (isProtectedOfficialPoll(targetPoll)) {
        sounds.playWarning();
        showToast('기본 공식 투표소는 삭제할 수 없습니다.');
        return;
      }

      await deletePollAsync(targetPoll.id);
      const remaining = allPolls.filter(
        (p) => p.id !== targetPoll.id && !isRemovedOfficialPoll(p)
      );
      const nextList =
        remaining.length > 0
          ? remaining
          : getAllPolls().filter((p) => p.id !== targetPoll.id && !isRemovedOfficialPoll(p));
      setAllPolls(nextList);
      setEditingTargetPoll(null);

      const wasCurrentRoomPoll = targetPoll.id === currentPollRef.current.id;
      if (wasCurrentRoomPoll && nextList[0]) {
        currentPollRef.current = nextList[0];
        setCurrentPoll(nextList[0]);
        setCandidates(nextList[0].candidates);
      }
      sounds.playClick();
      if (entryStage !== 'lobby' && wasCurrentRoomPoll) {
        handleReturnToLobby();
      }
      showToast(`🗑️ [${targetPoll.title}] 투표소가 삭제되었습니다.`);
    },
    [allPolls, editingTargetPoll, entryStage, handleReturnToLobby, showToast]
  );

  // Select a poll from Lobby ('lobby') -> immediately enter the 3D Polling Station with unspawned avatar & simple floating popup
  const handleSelectPollForEntry = useCallback(
    (selectedPoll: PollStation) => {
      const normalizedPoll = normalizeTargetPoll(selectedPoll);
      const nextEffectiveTheme = normalizePollTheme(normalizedPoll.theme, normalizedPoll.id);
      const nextOutfitTheme = resolvePollOutfitTheme(normalizedPoll);
      const isNewPoll = normalizedPoll.id !== currentPollRef.current.id;
      currentPollRef.current = normalizedPoll;
      isWinterThemeRef.current = nextEffectiveTheme === 'winter';
      isCinemaThemeRef.current = nextEffectiveTheme === 'cinema';
      outfitThemeRef.current = nextOutfitTheme;
      setIsChangingAvatar(false);
      setAlreadyVotedModalZone(null);
      setIsSignatureOpen(false);
      setIsBallotPaperOpen(false);
      setPinPromptPoll(null);
      setOperatorPinInput('');
      setOperatorPinError(null);
      setVerifiedOperatorPin('');
      setEditingTargetPoll(null);
      setCurrentPoll(normalizedPoll);
      setCandidates(normalizedPoll.candidates);

      if (normalizedPoll.isOfficial) {
        setOfficialChannelState(
          buildOfficialChannelState(normalizedPoll.candidates, onlineCountRef.current)
        );
      } else {
        setOfficialChannelState({
          activeChannelIndex: 1,
          channelVotes: 0,
          totalCumulativeVotes: 0,
          allChannels: [],
        });
      }

      isCastingRef.current = false;
      if (isNewPoll) {
        hasVotedRef.current = false;
        votedOptionIdRef.current = null;
        setCurrentStep(1);
        setHasBallot(false);
        setHasStamped(false);
        setHasVoted(false);
        setUserVoteId(null);
        setVotedOptionId(null);
        setVoteTimestamp('');
        setHasSavedCert(false);
      } else {
        setHasBallot(false);
        setHasStamped(false);
        setUserVoteId(null);
      }

      // Immediately synchronize voter roll status (DB + local) upon poll selection/entry
      syncMyVoteStatusForPoll(normalizedPoll.id);

      ensurePollAndOptionsExist(normalizedPoll).then(() => {
        syncTalliesFromDB(normalizedPoll, normalizedPoll.candidates);
      });

      // Position camera cleanly onto the 3D polling station interior while keeping local avatar hidden until clicked
      isAvatarSpawnedRef.current = false;
      avatarSpawnAnimRef.current = { active: false, elapsed: 0, duration: 0.26, fromScale: 0.2 };
      setIsAvatarSpawned(false);
      if (playerRef.current) {
        playerRef.current.setOutfitTheme(nextOutfitTheme);
        playerRef.current.group.visible = false;
        playerRef.current.group.position.set(spawnPos.x, 0, spawnPos.z);
        playerRef.current.lookAtAngle(Math.PI);
        lastBroadcastPosRef.current = { x: spawnPos.x, z: spawnPos.z, rotY: Math.PI };
      }
      npcRef.current?.setOutfitTheme(nextOutfitTheme);
      cameraStateRef.current.targetPanOffset.set(0, 0, 0);
      handleCameraReset();

      setLobbyResultsPoll(null);
      setEntryStage('in_room');
    },
    [
      normalizeTargetPoll,
      syncTalliesFromDB,
      syncMyVoteStatusForPoll,
      handleCameraReset,
      spawnPos.x,
      spawnPos.z,
    ]
  );

  // One-click Avatar Selection -> immediately pop-spawn local 3D character (scale 0.2 -> 1.0), activate HUD, and connect multiplayer!
  const handleSpawnAvatarInRoom = (
    selectedNickname: string,
    selectedAvatar: AvatarType,
    selectedPoll: PollStation
  ) => {
    const normalizedSelected = normalizeAvatarType(selectedAvatar);
    const trimmedName = selectedNickname.trim() || generateRandomNickname();
    const normalizedPoll = normalizeTargetPoll(selectedPoll);
    const nextOutfitTheme = resolvePollOutfitTheme(normalizedPoll);
    outfitThemeRef.current = nextOutfitTheme;
    nicknameRef.current = trimmedName;
    avatarTypeRef.current = normalizedSelected;

    // Start 0.26s bouncy pop-in animation BEFORE setting avatarType so even a rebuilt avatar starts at scale 0.2
    isAvatarSpawnedRef.current = true;
    avatarSpawnAnimRef.current = { active: true, elapsed: 0, duration: 0.26, fromScale: 0.2 };

    setIsChangingAvatar(false);
    setNickname(trimmedName);
    setAvatarType(normalizedSelected);
    try {
      localStorage.setItem(AVATAR_STORAGE_KEY, normalizedSelected);
      localStorage.setItem(NICKNAME_STORAGE_KEY, trimmedName);
    } catch {
      // ignore storage error
    }

    if (!authUserId) {
      ensureAnonymousAuth().then((uid) => {
        if (uid) setAuthUserId(uid);
      });
    }

    if (playerRef.current) {
      playerRef.current.setOutfitTheme(nextOutfitTheme);
      playerRef.current.group.position.set(spawnPos.x, 0, spawnPos.z);
      playerRef.current.lookAtAngle(Math.PI);
      playerRef.current.group.visible = true;
      playerRef.current.group.scale.setScalar(0.2);
      syncLocalPlayerNameTag(playerRef.current, trimmedName);
      lastBroadcastPosRef.current = { x: spawnPos.x, z: spawnPos.z, rotY: Math.PI };
    }
    npcRef.current?.setOutfitTheme(nextOutfitTheme);
    cameraStateRef.current.targetPanOffset.set(0, 0, 0);

    sounds.playChime();
    setIsAvatarSpawned(true);
    setEntryStage('in_room');

    syncMyVoteStatusForPoll(normalizedPoll.id).then((status) => {
      if (currentPollRef.current.id !== normalizedPoll.id) return;
      if (!isPollPermanent(normalizedPoll) && isPollExpired(normalizedPoll)) {
        showToast(`🏁 [${normalizedPoll.title}] 투표가 마감되어 개표 참관 모드로 입장했습니다!`);
      } else if (status?.hasVoted || hasVotedRef.current) {
        showToast(
          `✅ [${normalizedPoll.title}] 이미 투표를 완료하셨습니다. 자유롭게 참관하거나 1번 교부대에서 재투표할 수 있습니다.`
        );
      } else {
        showToast(`[${normalizedPoll.title}] 투표소에 입장했습니다! 1번 교부대로 이동하세요.`);
      }
    });
  };

  // In-Room Live Avatar & Nickname Hot-Swap: preserves 100% of current (x, y, z), rotation.y, camera, and voting progress!
  const handleChangeAvatarInRoom = useCallback(
    (selectedNickname: string, selectedAvatar: AvatarType) => {
      const normalizedSelected = normalizeAvatarType(selectedAvatar);
      const trimmedName = selectedNickname.trim() || generateRandomNickname();
      const activeOutfitTheme = resolvePollOutfitTheme(currentPollRef.current);
      outfitThemeRef.current = activeOutfitTheme;

      // Update synchronous refs immediately so next heartbeat & immediate syncProfile carry the new profile
      nicknameRef.current = trimmedName;
      avatarTypeRef.current = normalizedSelected;
      setIsChangingAvatar(false);

      try {
        localStorage.setItem(AVATAR_STORAGE_KEY, normalizedSelected);
        localStorage.setItem(NICKNAME_STORAGE_KEY, trimmedName);
      } catch {
        // ignore storage error
      }

      let curX = spawnPos.x;
      let curY = 0;
      let curZ = spawnPos.z;
      let curRotY = Math.PI;

      if (sceneRef.current && playerRef.current) {
        curX = playerRef.current.group.position.x;
        curY = playerRef.current.group.position.y;
        curZ = playerRef.current.group.position.z;
        curRotY = playerRef.current.group.rotation.y;

        // Detach overhead nameTag sprite before disposing old 3D avatar mesh resources
        if (playerNameTagRef.current?.sprite.parent === playerRef.current.group) {
          playerRef.current.group.remove(playerNameTagRef.current.sprite);
        }
        sceneRef.current.remove(playerRef.current.group);
        playerRef.current.dispose();

        const nextAvatar = createProceduralAvatar(normalizedSelected, undefined, activeOutfitTheme);
        nextAvatar.group.position.set(curX, curY, curZ);
        nextAvatar.lookAtAngle(curRotY);
        nextAvatar.group.visible = isAvatarSpawnedRef.current;
        nextAvatar.group.scale.setScalar(0.3);
        syncLocalPlayerNameTag(nextAvatar, trimmedName);
        sceneRef.current.add(nextAvatar.group);
        playerRef.current = nextAvatar;
      }

      // Trigger 0.25s bouncy scale pop animation (0.3 -> 1.0) right on the spot
      avatarSpawnAnimRef.current = { active: true, elapsed: 0, duration: 0.25, fromScale: 0.3 };

      setNickname(trimmedName);
      setAvatarType(normalizedSelected);

      // Immediately broadcast new avatarType & nickname over existing voteverse_room_${pollId} channel without reconnecting
      lastBroadcastTimeRef.current = performance.now();
      lastBroadcastPosRef.current = { x: curX, z: curZ, rotY: curRotY };
      roomHandleRef.current?.syncProfile({
        nickname: trimmedName,
        avatarType: normalizedSelected,
        x: curX,
        z: curZ,
        rotY: curRotY,
        isMoving: isMovingRef.current,
      });

      sounds.playChime();
      showToast('🎭 현재 위치에서 아바타와 닉네임이 즉시 변경되었습니다!');
    },
    [spawnPos.x, spawnPos.z, syncLocalPlayerNameTag, showToast]
  );

  // Step 1: Complete Signature
  const handleSignatureComplete = () => {
    setIsSignatureOpen(false);
    setHasBallot(true);
    setCurrentStep(2);
    showToast('본인 확인 완료! 투표용지를 받았습니다. 2번 기표소로 이동하세요.');
  };

  // Step 2: Complete Stamping in Booth
  const handleBallotStamped = (candidateId: string) => {
    setIsBallotPaperOpen(false);
    setUserVoteId(candidateId);
    setHasStamped(true);
    setCurrentStep(3);
    showToast('투표용지를 소중히 접었습니다. 3번 투표함에 넣어주세요!');
  };

  // Re-vote / Reset for current poll (deletes user's DB vote, syncs tallies, resets state & moves avatar to Zone 1)
  const handleResetSimulation = async (options?: {
    openSignatureImmediately?: boolean;
    moveAvatarToDesk?: boolean;
  }) => {
    sounds.playClick();
    isCastingRef.current = false;
    const prevOption = votedOptionIdRef.current || userVoteId || undefined;
    const res = await resetMyVote(currentPoll.id, prevOption);

    hasVotedRef.current = false;
    votedOptionIdRef.current = null;
    setCurrentStep(1);
    setHasBallot(false);
    setHasStamped(false);
    setHasVoted(false);
    setUserVoteId(null);
    setVotedOptionId(null);
    setVoteTimestamp('');
    setHasSavedCert(false);
    setIsResultsOpen(false);
    setIsCertificateOpen(false);
    setIsExitModalOpen(false);
    setAlreadyVotedModalZone(null);

    const shouldMoveToDesk = options?.moveAvatarToDesk !== false;
    if (shouldMoveToDesk && playerRef.current) {
      playerRef.current.group.position.set(-6.5, 0, -2.3);
      playerRef.current.lookAtAngle(Math.PI);
      lastBroadcastPosRef.current = { x: -6.5, z: -2.3, rotY: Math.PI };
      cameraStateRef.current.targetPanOffset.set(0, 0, 0);
      setActiveZoneNear('desk');
      roomHandleRef.current?.sendMove(
        -6.5,
        -2.3,
        Math.PI,
        false,
        nicknameRef.current,
        avatarTypeRef.current
      );
    }

    await syncTalliesFromDB(currentPoll, currentPoll.candidates);

    if (options?.openSignatureImmediately && !isPollExpired(currentPoll)) {
      setIsSignatureOpen(true);
      showToast('기존 투표가 취소되었습니다. 본인확인 서명 후 새 투표용지를 교부받으세요!');
      return;
    }

    if (!res.success && res.error) {
      showToast(`로컬 투표 기록을 초기화했습니다. (DB 알림: ${res.error})`);
    } else {
      showToast('기존 투표가 초기화되었습니다. 1번 본인확인대에서 바로 재투표를 진행하세요!');
    }
  };

  const handleRevoteFromAlreadyVotedModal = async () => {
    if (isRevotingFromModal) return;
    const sourceZone = alreadyVotedModalZone;
    setIsRevotingFromModal(true);
    try {
      await handleResetSimulation({
        openSignatureImmediately: true,
        moveAvatarToDesk: sourceZone !== 'desk',
      });
    } finally {
      setIsRevotingFromModal(false);
    }
  };

  const handleSendEmote = useCallback((emoji: string, label: string, emoteId: EmoteId) => {
    playEmoteSound(emoteId, false);
    playerRef.current?.triggerEmote(emoji, label, emoteId);
    roomHandleRef.current?.sendEmote(emoji, label, emoteId);
  }, []);

  const handleToggleMute = () => {
    const next = !isMuted;
    sounds.isMuted = next;
    setIsMuted(next);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 select-none">
      {/* 3D WebGL Canvas Mount Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full touch-none" />

      {/* 1-A. Direct Invite Link (?poll=ID) Resolution Floating Pill (3D room remains crystal-clear behind) */}
      {entryStage === 'resolving_link' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/15">
          <div className="rounded-2xl bg-slate-900/80 backdrop-blur-sm border border-white/15 px-5 py-3.5 shadow-2xl flex items-center gap-2.5 text-sky-200 font-bold text-xs sm:text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400 shrink-0" />
            <span>초대받은 투표소로 이동 중입니다...</span>
          </div>
        </div>
      )}

      {/* 1-B. Pure Polling Station Catalog Lobby ('lobby' — zero avatar/nickname UI) */}
      {entryStage === 'lobby' && (
        <AvatarSelectModal
          externalPolls={allPolls}
          authUserId={authUserId}
          unlockedPrivatePollIds={unlockedPrivatePollIds}
          onUnlockPrivatePoll={handleUnlockPrivatePoll}
          onPollsUpdated={handlePollsUpdated}
          onCopyInviteLink={handleCopyPollInviteLink}
          isMasterAdmin={isMasterAdmin}
          onToggleMasterAdmin={handleToggleMasterAdmin}
          onOpenPollManage={handleRequestPollManage}
          onOpenResultsDirect={(poll, openOfficialDocs) => {
            setLobbyResultsPoll({ poll, openOfficialDocs });
            fetchPollTalliesFromDB(poll.id, poll.candidates).then((fresh) => {
              if (!fresh) return;
              setAllPolls((prev) =>
                prev.map((p) => (p.id === poll.id ? { ...p, candidates: fresh } : p))
              );
              setLobbyResultsPoll((prev) =>
                prev && prev.poll.id === poll.id
                  ? { ...prev, poll: { ...prev.poll, candidates: fresh } }
                  : prev
              );
            });
          }}
          onSelectPollForEntry={handleSelectPollForEntry}
        />
      )}

      {/* 1-C. Ultra-Simple One-Click Floating Avatar Selection Popup Directly Over Live 3D Room (Entry Mode & In-Room Change Mode) */}
      {isInRoom && (!isAvatarSpawned || isChangingAvatar) && (
        <PollAvatarEntryModal
          poll={{
            ...currentPoll,
            candidates,
          }}
          mode={isAvatarSpawned && isChangingAvatar ? 'change' : 'entry'}
          initialNickname={nickname}
          currentAvatarType={avatarType}
          authUserId={authUserId}
          isPrivateUnlocked={unlockedPrivatePollIds.has(currentPoll.id)}
          onUnlockPrivatePoll={handleUnlockPrivatePoll}
          onBackToLobby={handleReturnToLobby}
          onCloseChange={() => setIsChangingAvatar(false)}
          onSelectAvatarAndSpawn={handleSpawnAvatarInRoom}
          onApplyAvatarChange={handleChangeAvatarInRoom}
        />
      )}

      {/* 1-B. Direct Results Modal opened from Lobby Card */}
      {lobbyResultsPoll && (() => {
        const syncedLobbyPoll =
          allPolls.find((p) => p.id === lobbyResultsPoll.poll.id) || lobbyResultsPoll.poll;
        const isLobbyPollClosed =
          !isPollPermanent(syncedLobbyPoll) &&
          Boolean(syncedLobbyPoll.expiresAt && syncedLobbyPoll.expiresAt <= nowTs);
        const lobbyChannelState = syncedLobbyPoll.isOfficial
          ? buildOfficialChannelState(
              syncedLobbyPoll.candidates,
              getLobbyPollPresenceCount(syncedLobbyPoll.id)
            )
          : null;

        return (
          <ResultsModal
            candidates={syncedLobbyPoll.candidates}
            pollTitle={syncedLobbyPoll.title}
            pollTheme={normalizePollTheme(syncedLobbyPoll.theme, syncedLobbyPoll.id)}
            pollId={syncedLobbyPoll.id}
            nickname={nickname}
            maxVoters={syncedLobbyPoll.maxVoters || 100}
            userVoteId={null}
            isClosed={isLobbyPollClosed}
            expiresAt={syncedLobbyPoll.expiresAt}
            isPermanent={isPollPermanent(syncedLobbyPoll)}
            resultVisibility={syncedLobbyPoll.resultVisibility}
            canClosePoll={false}
            isLobbyDirectView
            initialOpenOfficialDocs={Boolean(lobbyResultsPoll.openOfficialDocs)}
            isOfficial={syncedLobbyPoll.isOfficial}
            allChannels={lobbyChannelState?.allChannels || []}
            activeChannelIndex={lobbyChannelState?.activeChannelIndex || 1}
            onRealtimeCandidateUpdate={(updated) => {
              setAllPolls((prev) =>
                prev.map((p) =>
                  p.id === syncedLobbyPoll.id ? { ...p, candidates: updated } : p
                )
              );
            }}
            onClose={() => setLobbyResultsPoll(null)}
          />
        );
      })()}

      {/* 2. HUD & Step Pipeline Overlay (shown only after avatar is spawned) */}
      {isActiveInRoom && (
        <CollapsibleHUD
          currentStep={currentStep}
          activeZoneNear={activeZoneNear}
          onInteract={handleInteract}
          hasVoted={hasVoted}
          isClosed={isCurrentPollClosed}
          winnerSummaryText={currentWinnerSummary.summaryText}
          onOpenCertificate={() => {
            sounds.playClick();
            setIsCertificateOpen(true);
          }}
          onOpenResults={() => {
            sounds.playClick();
            setIsResultsOpen(true);
          }}
          onReset={() => handleResetSimulation()}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          nickname={nickname}
          pollTitle={currentPoll.title}
          pollTheme={effectivePollTheme}
          totalVoters={totalVotes}
          maxVoters={maxCapacity}
          isOfficial={currentPoll.isOfficial}
          isPermanent={isPollPermanent(currentPoll)}
          expiresAt={currentPoll.expiresAt}
          resultVisibility={currentPoll.resultVisibility}
          activeChannelIndex={officialChannelState.activeChannelIndex}
          channelVotes={officialChannelState.channelVotes}
          cumulativeVotes={officialChannelState.totalCumulativeVotes}
          onlineCount={onlineCount}
          isRealtimeConnected={isRealtimeConnected}
          onSendEmote={handleSendEmote}
          showOperatorManage={showOperatorManageButton}
          isMasterAdmin={isMasterAdmin}
          onToggleMasterAdmin={handleToggleMasterAdmin}
          onOpenOperatorManage={() => handleRequestPollManage(currentPoll)}
          onOpenAvatarChange={() => setIsChangingAvatar(true)}
          onCopyInviteLink={() => handleCopyPollInviteLink(currentPoll)}
          onOpenLobby={() => {
            sounds.playClick();
            handleReturnToLobby();
          }}
        />
      )}

      {/* 2-A0. Super-Admin Master Operator Password Verification Modal (Works in both Lobby & In-Room; zero PIN hints leaked) */}
      {isMasterPinModalOpen && (
        <div
          onClick={() => {
            setIsMasterPinModalOpen(false);
            setMasterPinInput('');
            setMasterPinError(null);
          }}
          className="fixed inset-0 z-[78] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm bg-slate-900 border border-amber-500/40 rounded-2xl p-5 shadow-2xl text-slate-100"
          >
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setIsMasterPinModalOpen(false);
                setMasterPinInput('');
                setMasterPinError(null);
              }}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4" />
              </div>
              <div className="min-w-0 pr-6">
                <h3 className="text-sm font-extrabold text-white">
                  마스터 운영자 모드 인증
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  보트버스 선거관리위원회 최고 관리자 전용
                </p>
              </div>
            </div>

            <form onSubmit={handleMasterPinSubmit} className="space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                마스터 운영자 비밀번호를 입력하면 공식 투표소 3곳의 사진·후보·주제 수정 및 전체 투표소 통합 관리 권한이 활성화됩니다.
              </p>

              <div>
                <input
                  type="password"
                  autoFocus
                  required
                  value={masterPinInput}
                  onChange={(e) => {
                    setMasterPinInput(e.target.value);
                    if (masterPinError) setMasterPinError(null);
                  }}
                  placeholder="마스터 운영자 비밀번호 입력"
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-600 rounded-xl text-center font-mono text-sm font-bold text-white tracking-widest focus:outline-none focus:border-amber-400"
                />
                {masterPinError && (
                  <p className="text-[11px] text-rose-400 font-semibold mt-1.5">
                    {masterPinError}
                  </p>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setIsMasterPinModalOpen(false);
                    setMasterPinInput('');
                    setMasterPinError(null);
                  }}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl transition cursor-pointer"
                >
                  운영자 ON
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2-A1. Mandatory 4-Digit Operator Admin Password Verification Modal for User-Created Polls (Works in Lobby & In-Room; zero PIN hints leaked) */}
      {pinPromptPoll && (
        <div
          onClick={() => {
            setPinPromptPoll(null);
            setOperatorPinInput('');
            setOperatorPinError(null);
          }}
          className="fixed inset-0 z-[76] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl text-slate-100"
          >
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setPinPromptPoll(null);
                setOperatorPinInput('');
                setOperatorPinError(null);
              }}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div className="min-w-0 pr-6">
                <h3 className="text-sm font-extrabold text-white">
                  운영자 관리 비밀번호 확인
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  {pinPromptPoll.title}
                </p>
              </div>
            </div>

            <form onSubmit={handleOperatorPinSubmit} className="space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                투표소 개설 시 설정한 <strong>4자리 관리 비밀번호</strong>를 입력하면 사진·후보 수정 및 마감·삭제 메뉴가 열립니다.
              </p>

              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  required
                  value={operatorPinInput}
                  onChange={(e) => {
                    setOperatorPinInput(e.target.value.replace(/\D/g, ''));
                    if (operatorPinError) setOperatorPinError(null);
                  }}
                  placeholder="4자리 비밀번호 입력"
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-600 rounded-xl text-center font-mono text-base font-bold text-white tracking-widest focus:outline-none focus:border-amber-400"
                />
                {operatorPinError && (
                  <p className="text-[11px] text-rose-400 font-semibold mt-1.5">
                    {operatorPinError}
                  </p>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setPinPromptPoll(null);
                    setOperatorPinInput('');
                    setOperatorPinError(null);
                  }}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl transition cursor-pointer"
                >
                  비밀번호 확인
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2-A2. Unified Poll, Photo & Candidate Management Modal (Works for Official Polls in Master Mode & User-Created Polls in Lobby/In-Room) */}
      {editingTargetPoll && (() => {
        const activeEditPoll =
          editingTargetPoll.id === currentPoll.id
            ? { ...currentPoll, candidates }
            : allPolls.find((p) => p.id === editingTargetPoll.id) || editingTargetPoll;
        const isEditTargetClosed =
          !isPollPermanent(activeEditPoll) &&
          Boolean(activeEditPoll.expiresAt && activeEditPoll.expiresAt <= nowTs);

        return (
          <EditCandidatesModal
            poll={activeEditPoll}
            verifiedPin={verifiedOperatorPin}
            isMasterAdmin={isMasterAdmin}
            isPollClosed={isEditTargetClosed}
            onClosePollNow={() => handleClosePollNow(activeEditPoll, verifiedOperatorPin)}
            onPollScheduleChanged={({
              isPermanent: nextPerm,
              expiresAt: nextExp,
              durationHours: nextDur,
            }) => {
              const applySchedule = (base: PollStation): PollStation => ({
                ...base,
                isPermanent: nextPerm,
                expiresAt: nextPerm ? undefined : nextExp,
                ...(typeof nextDur === 'number' ? { durationHours: nextDur } : {}),
              });

              setAllPolls((prev) =>
                prev.map((p) => (p.id === activeEditPoll.id ? applySchedule(p) : p))
              );
              setEditingTargetPoll((prev) =>
                prev && prev.id === activeEditPoll.id ? applySchedule(prev) : prev
              );
              setLobbyResultsPoll((prev) =>
                prev && prev.poll.id === activeEditPoll.id
                  ? { ...prev, poll: applySchedule(prev.poll) }
                  : prev
              );
              if (activeEditPoll.id === currentPollRef.current.id) {
                setCurrentPoll((prev) => {
                  const next = applySchedule(prev);
                  currentPollRef.current = next;
                  return next;
                });
              }
              setNowTs(Date.now());
              showToast(`🔄 [${activeEditPoll.title}] 마감 해제 및 투표 재오픈이 즉시 반영되었습니다!`);
            }}
            onDeletePoll={() => handleDeleteTargetPoll(activeEditPoll)}
            onVotesReset={(zeroedCandidates) => {
              setAllPolls((prev) =>
                prev.map((p) =>
                  p.id === activeEditPoll.id ? { ...p, candidates: zeroedCandidates } : p
                )
              );
              setEditingTargetPoll((prev) =>
                prev && prev.id === activeEditPoll.id
                  ? { ...prev, candidates: zeroedCandidates }
                  : prev
              );
              if (activeEditPoll.id === currentPollRef.current.id) {
                const resetCurrent: PollStation = {
                  ...currentPollRef.current,
                  candidates: zeroedCandidates,
                };
                currentPollRef.current = resetCurrent;
                setCurrentPoll(resetCurrent);
                setCandidates(zeroedCandidates);
                if (resetCurrent.isOfficial) {
                  setOfficialChannelState(
                    buildOfficialChannelState(zeroedCandidates, onlineCountRef.current)
                  );
                }
                hasVotedRef.current = false;
                votedOptionIdRef.current = null;
                setHasVoted(false);
                setVotedOptionId(null);
                setHasBallot(false);
                setHasStamped(false);
                setUserVoteId(null);
                setVoteTimestamp('');
                setHasSavedCert(false);
                setCurrentStep(1);
                setAlreadyVotedModalZone(null);
                envResultRef.current?.updateElectionPosterWall(
                  resetCurrent.title,
                  zeroedCandidates
                );
              }
              showToast('🔄 투표 기록과 모든 후보의 득표수가 0표로 초기화되었습니다.');
            }}
            onSaved={(saved: SavedPollEditResult) => {
              const normalizedSavedTheme = normalizePollTheme(saved.theme, activeEditPoll.id);
              const updatedPoll: PollStation = {
                ...activeEditPoll,
                title: saved.title,
                description: saved.description,
                theme: normalizedSavedTheme,
                category: activeEditPoll.isOfficial ? activeEditPoll.category : saved.category,
                accessCode:
                  !activeEditPoll.isOfficial && saved.category === 'private'
                    ? saved.accessCode
                    : undefined,
                ...(saved.adminPin && !activeEditPoll.isOfficial
                  ? { adminPin: saved.adminPin }
                  : {}),
                maxVoters: saved.maxVoters,
                isPermanent: saved.isPermanent,
                expiresAt: saved.isPermanent ? undefined : saved.expiresAt,
                durationHours: saved.durationHours,
                resultVisibility: normalizeResultVisibility(saved.resultVisibility),
                candidates: saved.candidates,
              };

              if (updatedPoll.category === 'private') {
                handleUnlockPrivatePoll(updatedPoll.id);
              }
              if (saved.adminPin && !activeEditPoll.isOfficial) {
                setVerifiedOperatorPin(saved.adminPin);
              }

              setAllPolls((prev) =>
                prev.map((p) => (p.id === updatedPoll.id ? updatedPoll : p))
              );
              setLobbyResultsPoll((prev) =>
                prev && prev.poll.id === updatedPoll.id
                  ? { ...prev, poll: updatedPoll }
                  : prev
              );

              if (updatedPoll.id === currentPollRef.current.id) {
                currentPollRef.current = updatedPoll;
                setCandidates(saved.candidates);
                setCurrentPoll(updatedPoll);
                if (updatedPoll.isOfficial) {
                  setOfficialChannelState(
                    buildOfficialChannelState(saved.candidates, onlineCountRef.current)
                  );
                }
                envResultRef.current?.updateBannerTitle(updatedPoll.title);
                envResultRef.current?.updateElectionPosterWall(
                  updatedPoll.title,
                  saved.candidates
                );
              }

              setNowTs(Date.now());
              setEditingTargetPoll(null);
              showToast(
                '✅ 투표소 설정(마감·정원·공개·테마·후보)이 즉시 반영되었습니다! (기존 득표수 100% 유지)'
              );
            }}
            onClose={() => setEditingTargetPoll(null)}
          />
        );
      })()}

      {/* 2-B. Projected 3D-to-2D Avatar Return Chip (only visible when panned away; clipped if behind camera z > 1) */}
      <button
        ref={pannedAvatarBadgeRef}
        type="button"
        onClick={() => {
          sounds.playClick();
          cameraStateRef.current.targetPanOffset.set(0, 0, 0);
        }}
        className="hidden absolute top-0 left-0 z-20 items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/85 hover:bg-sky-600/90 border border-sky-400/50 text-sky-200 hover:text-white text-[11px] font-bold shadow-lg backdrop-blur-sm pointer-events-auto cursor-pointer whitespace-nowrap transition-colors"
        title="클릭하여 내 아바타 중심으로 초점 복귀"
      >
        <span>📍 내 아바타로 복귀</span>
      </button>

      {/* 2-C. Right-Edge Slim Camera Quick-Control Capsule (shown only after avatar is spawned) */}
      {isActiveInRoom && (
        <div
          className="absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-30 pointer-events-auto"
          aria-label="360도 시점 빠른 조작"
        >
          <div className="flex flex-col items-center gap-1 sm:gap-1.5 bg-slate-900/72 backdrop-blur-md border border-slate-700/80 rounded-2xl p-1 sm:p-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                handleCameraZoomIn();
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700 hover:border-sky-400/50 text-slate-100 hover:text-sky-200 flex items-center justify-center transition active:scale-95 cursor-pointer"
              title="화면 확대 (줌인 · + 키)"
              aria-label="화면 확대"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </button>

            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                handleCameraZoomOut();
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700 hover:border-sky-400/50 text-slate-100 hover:text-sky-200 flex items-center justify-center transition active:scale-95 cursor-pointer"
              title="화면 축소 (줌아웃 · - 키)"
              aria-label="화면 축소"
            >
              <Minus className="w-4 h-4 stroke-[2.5]" />
            </button>

            <div className="w-5 h-px bg-slate-700/80 my-0.5" />

            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                handleCameraRotate90();
              }}
              className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl bg-slate-800/85 hover:bg-sky-500/25 border border-slate-700 hover:border-sky-400/50 text-slate-100 hover:text-sky-200 flex flex-col items-center justify-center gap-0.5 transition active:scale-95 cursor-pointer"
              title="시점 90° 회전 (왼쪽 창가 및 투표소 사방 둘러보기 · Q/E 키)"
              aria-label="시점 90도 회전"
            >
              <RotateCw className="w-3.5 h-3.5 text-sky-300 stroke-[2.4]" />
              <span className="text-[9px] font-extrabold leading-none tracking-tight text-slate-200">
                90°
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                handleCameraReset();
              }}
              className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 hover:border-sky-300 text-sky-200 hover:text-white flex flex-col items-center justify-center gap-0.5 transition active:scale-95 cursor-pointer"
              title="기본 쿼터뷰 시점 및 초점 초기화 (R 키)"
              aria-label="기본 시점 초기화"
            >
              <Crosshair className="w-3.5 h-3.5 text-sky-300 stroke-[2.4]" />
              <span className="text-[9px] font-extrabold leading-none tracking-tight">
                기본
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Mobile Virtual Joystick (bottom-left, shown only after avatar is spawned) */}
      {isActiveInRoom && (
        <div className="absolute bottom-6 left-6 z-30 pointer-events-auto sm:hidden">
          <VirtualJoystick
            onMove={handleJoystickMove}
            onStop={handleJoystickStop}
          />
        </div>
      )}

      {/* 3-B. Voter Roll Notice Modal (Blocks duplicate ballot issuance at Zone 1 & direct Zone 2/3 access when already voted) */}
      {alreadyVotedModalZone && (
        <div
          onClick={() => {
            if (!isRevotingFromModal) {
              sounds.playClick();
              setAlreadyVotedModalZone(null);
            }
          }}
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md bg-slate-900 border border-emerald-500/45 rounded-2xl p-5 sm:p-6 shadow-2xl text-slate-100"
          >
            <button
              type="button"
              disabled={isRevotingFromModal}
              onClick={() => {
                sounds.playClick();
                setAlreadyVotedModalZone(null);
              }}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer disabled:opacity-50"
              aria-label="닫기"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3 mb-3.5 pr-6">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-emerald-300 mb-0.5">
                  보트버스 선거관리위원회 · 선거인명부 대조 완료
                </p>
                <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug break-keep">
                  {alreadyVotedModalZone === 'desk'
                    ? '📋 선거인명부 확인 안내 — 이미 투표 완료'
                    : '📋 이미 투표를 완료하셨습니다'}
                </h3>
              </div>
            </div>

            <div className="rounded-xl bg-slate-800/75 border border-slate-700/80 p-3.5 mb-4 text-xs sm:text-[13px] text-slate-200 leading-relaxed break-keep">
              선거인명부 조회 결과, 본 투표소에서 이미 소중한 한 표를 행사하셨습니다. 투표용지는 중복 교부받을 수 없으며, 선택을 변경하시려면 기존 투표를 취소하고 재투표하실 수 있습니다.
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={isRevotingFromModal}
                onClick={handleRevoteFromAlreadyVotedModal}
                className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-sky-950/40"
              >
                {isRevotingFromModal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>기존 투표 취소 및 새 용지 준비 중...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>
                      {alreadyVotedModalZone === 'desk'
                        ? '🔄 재투표하기 (기존 표 취소 후 새 용지 받기)'
                        : '🔄 재투표하기 (기존 표 취소 후 1번 본인확인대로 이동)'}
                    </span>
                  </>
                )}
              </button>

              {(hasSavedCert || Boolean(voteTimestamp) || hasVoted) && (
                <button
                  type="button"
                  disabled={isRevotingFromModal}
                  onClick={() => {
                    sounds.playClick();
                    setAlreadyVotedModalZone(null);
                    setIsCertificateOpen(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/45 text-emerald-200 hover:text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <FileCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>🎫 내 투표확인증 보기</span>
                </button>
              )}

              <button
                type="button"
                disabled={isRevotingFromModal}
                onClick={() => {
                  sounds.playClick();
                  setAlreadyVotedModalZone(null);
                  setIsResultsOpen(true);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/90 text-sky-200 hover:text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 text-sky-400 shrink-0" />
                <span>📊 개표 전광판 · 방명록 보기</span>
              </button>

              <button
                type="button"
                disabled={isRevotingFromModal}
                onClick={() => {
                  sounds.playClick();
                  setAlreadyVotedModalZone(null);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white font-semibold text-xs transition cursor-pointer"
              >
                닫기 (투표소 둘러보기)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Step 1: Signature Modal */}
      {isSignatureOpen && !hasVoted && (
        <SignatureModal
          nickname={nickname}
          onComplete={handleSignatureComplete}
          onClose={() => setIsSignatureOpen(false)}
        />
      )}

      {/* 5. Step 2: Ballot Paper Voting Modal */}
      {isBallotPaperOpen && !hasVoted && (
        <BallotPaperModal
          candidates={candidates}
          pollTitle={currentPoll.title}
          pollTheme={effectivePollTheme}
          onComplete={handleBallotStamped}
          onClose={() => setIsBallotPaperOpen(false)}
        />
      )}

      {/* 6. Step 4: Results Billboard Modal */}
      {isResultsOpen && (
        <ResultsModal
          candidates={candidates}
          pollTitle={currentPoll.title}
          pollTheme={effectivePollTheme}
          pollId={currentPoll.id}
          nickname={nickname}
          maxVoters={maxCapacity}
          userVoteId={userVoteId || votedOptionId}
          isClosed={isCurrentPollClosed}
          expiresAt={currentPoll.expiresAt}
          isPermanent={isPollPermanent(currentPoll)}
          resultVisibility={currentPoll.resultVisibility}
          canClosePoll={
            !isProtectedOfficialPoll(currentPoll) &&
            (isMasterAdmin || Boolean(verifiedOperatorPin))
          }
          onClosePollNow={
            !isProtectedOfficialPoll(currentPoll) &&
            (isMasterAdmin || Boolean(verifiedOperatorPin))
              ? () => handleClosePollNow(currentPoll, verifiedOperatorPin)
              : undefined
          }
          isOfficial={currentPoll.isOfficial}
          allChannels={officialChannelState.allChannels}
          activeChannelIndex={officialChannelState.activeChannelIndex}
          onRealtimeCandidateUpdate={(updated) => {
            setCandidates(updated);
            if (currentPoll.isOfficial) {
              setOfficialChannelState(buildOfficialChannelState(updated, onlineCountRef.current));
            }
          }}
          guestbookMessages={guestbookMessages}
          isGuestbookLoading={isGuestbookLoading}
          onPostGuestbook={handlePostGuestbook}
          onOpenCertificate={() => {
            setIsResultsOpen(false);
            setIsCertificateOpen(true);
          }}
          onResetVotes={() => handleResetSimulation()}
          onSwitchPoll={handleReturnToLobby}
          onClose={() => setIsResultsOpen(false)}
        />
      )}

      {/* 7. Bonus: Digital Certificate Modal */}
      {isCertificateOpen && (
        <CertificateModal
          nickname={nickname}
          avatarType={avatarType}
          outfitTheme={outfitTheme}
          pollTitle={currentPoll.title}
          timestamp={voteTimestamp || '본 투표소 투표 완료 확인'}
          onClose={() => setIsCertificateOpen(false)}
          onOpenResults={() => {
            setIsCertificateOpen(false);
            setIsResultsOpen(true);
          }}
          onOpenLobby={handleReturnToLobby}
          onRestart={() => handleResetSimulation()}
        />
      )}

      {/* 8. Exit Door Interaction Modal */}
      {isExitModalOpen && (
        <ExitModal
          pollTitle={currentPoll.title}
          hasVoted={hasVoted}
          totalVotes={totalVotes}
          onOpenResults={() => {
            setIsExitModalOpen(false);
            setIsResultsOpen(true);
          }}
          onOpenLobby={handleReturnToLobby}
          onRevote={() => handleResetSimulation()}
          onClose={() => setIsExitModalOpen(false)}
        />
      )}

      {/* Floating Polite Toast Notification (z-[80] so it renders cleanly above Lobby & Avatar Entry modals too) */}
      {toastMessage && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-[80] px-4 py-2.5 rounded-xl bg-slate-900/95 border border-sky-400/50 text-sky-100 text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200 max-w-md w-[90vw] sm:w-max text-center pointer-events-none ${
            isActiveInRoom ? 'top-24' : 'top-5 sm:top-6'
          }`}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
