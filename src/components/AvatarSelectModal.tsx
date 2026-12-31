import React, { useState, useEffect, useMemo } from 'react';
import {
  PollStation,
  Candidate,
  ResultVisibility,
  PollTheme,
  normalizeResultVisibility,
  normalizePollTheme,
  isPhotoPollCandidates,
} from '../types';
import { sounds } from '../sound';
import { CandidateThumbnail } from './CandidateThumbnail';
import {
  getAllPolls,
  savePollAsync,
  deletePollAsync,
  BETA_DISCLAIMER_TEXT,
  checkPoliticalContent,
  formatRemainingTime,
  isPollExpired,
  isPollPermanent,
  computeOfficialStationNumber,
  formatClosedDateTimeKorean,
  formatScheduledDeadlineKorean,
  getPollWinnerSummary,
  isRemovedOfficialPoll,
} from '../data/presetPolls';
import {
  fetchVoteversePolls,
  subscribeAllPollsRealtime,
  subscribeLobbyPresenceCounts,
  subscribePollsMetaRealtime,
  unlockPollAdminSession,
  isPollOwnerOrAdmin,
  isProtectedOfficialPoll,
  findPrivatePollByAccessCode,
  RealtimeOptionUpdatePayload,
} from '../lib/voteverseBackend';
import {
  CreatePollModal,
  PollDurationSelector,
  ResultVisibilitySelector,
  CandidatePosterInput,
} from './CreatePollModal';
import { EditCandidatesModal } from './EditCandidatesModal';
import {
  compressImageFileToDataUrl,
  extractImageFileFromDataTransfer,
} from '../utils/candidateImage';
import {
  Lock,
  Unlock,
  PlusCircle,
  Link2,
  Check,
  Users,
  ArrowRight,
  Plus,
  Trash2,
  AlertTriangle,
  Clock,
  Layers,
  Pencil,
  X,
  BarChart3,
  Award,
  Trophy,
  Dices,
} from 'lucide-react';

export interface PollLobbyModalProps {
  externalPolls?: PollStation[];
  authUserId?: string | null;
  unlockedPrivatePollIds: Set<string>;
  onUnlockPrivatePoll: (pollId: string) => void;
  onPollsUpdated?: (polls: PollStation[]) => void;
  onCopyInviteLink: (poll: PollStation) => void;
  onOpenResultsDirect?: (poll: PollStation, openOfficialDocs?: boolean) => void;
  onSelectPollForEntry: (selectedPoll: PollStation) => void;
}

export const AvatarSelectModal: React.FC<PollLobbyModalProps> = ({
  externalPolls,
  authUserId,
  unlockedPrivatePollIds,
  onUnlockPrivatePoll,
  onPollsUpdated,
  onCopyInviteLink,
  onOpenResultsDirect,
  onSelectPollForEntry,
}) => {
  const [polls, setPolls] = useState<PollStation[]>(() =>
    (externalPolls && externalPolls.length > 0 ? externalPolls : getAllPolls()).filter(
      (p) => !isRemovedOfficialPoll(p)
    )
  );
  const [activeTab, setActiveTab] = useState<'public' | 'private' | 'create'>('public');

  useEffect(() => {
    if (externalPolls && externalPolls.length > 0) {
      setPolls(externalPolls.filter((p) => !isRemovedOfficialPoll(p)));
    }
  }, [externalPolls]);

  // Live per-poll concurrent visitor counts via Lobby Presence
  const [livePresenceCounts, setLivePresenceCounts] = useState<Record<string, number>>({});

  // Periodic tick for live countdown timer, DB fetch on lobby open, and Realtime updates
  const [, setTick] = useState<number>(0);
  useEffect(() => {
    let isMounted = true;

    fetchVoteversePolls().then((fetched) => {
      if (isMounted && fetched && fetched.length > 0) {
        const cleaned = fetched.filter((p) => !isRemovedOfficialPoll(p));
        setPolls(cleaned);
        onPollsUpdated?.(cleaned);
      }
    });

    const mergeRealtimeOption = (c: Candidate, payload: RealtimeOptionUpdatePayload): Candidate => {
      if (c.id !== payload.optionId) return c;
      const nextImg = payload.hasImageField
        ? payload.imageUrl || undefined
        : c.imageUrl;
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
          ? { imageUrl: nextImg, ...(nextImg ? { imageCrop: undefined } : {}) }
          : {}),
      };
    };

    const unsubscribeAll = subscribeAllPollsRealtime((payload) => {
      if (!isMounted) return;
      const { pollId } = payload;
      setPolls((prev) => {
        const next = prev.map((p) => {
          if (p.id !== pollId) return p;
          return {
            ...p,
            candidates: p.candidates.map((c) =>
              p.isOfficial
                ? c.id === payload.optionId
                  ? { ...c, votes: payload.votes }
                  : c
                : mergeRealtimeOption(c, payload)
            ),
          };
        });
        queueMicrotask(() => {
          if (isMounted) onPollsUpdated?.(next);
        });
        return next;
      });
    });

    const unsubscribeLobbyPresence = subscribeLobbyPresenceCounts((counts) => {
      if (isMounted) {
        setLivePresenceCounts(counts);
      }
    });

    const unsubscribeMeta = subscribePollsMetaRealtime(
      (pollId, expiresAt) => {
        if (!isMounted) return;
        setPolls((prev) => {
          const next = prev.map((p) => (p.id === pollId ? { ...p, expiresAt } : p));
          queueMicrotask(() => {
            if (isMounted) onPollsUpdated?.(next);
          });
          return next;
        });
      },
      (pollId, updatedCandidates) => {
        if (!isMounted) return;
        setPolls((prev) => {
          const next = prev.map((p) =>
            p.id === pollId ? { ...p, candidates: updatedCandidates } : p
          );
          queueMicrotask(() => {
            if (isMounted) onPollsUpdated?.(next);
          });
          return next;
        });
      }
    );

    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);

    return () => {
      isMounted = false;
      unsubscribeAll();
      unsubscribeLobbyPresence();
      unsubscribeMeta();
      window.clearInterval(timer);
    };
  }, [onPollsUpdated]);

  // Private Code Tab Input
  const [privateCode, setPrivateCode] = useState<string>('');
  const [privateCodeError, setPrivateCodeError] = useState<string | null>(null);
  const [isSearchingCode, setIsSearchingCode] = useState<boolean>(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Admin PIN Auth Modal (for Edit / Delete)
  const [adminAuthModal, setAdminAuthModal] = useState<{
    type: 'delete' | 'edit';
    poll: PollStation;
  } | null>(null);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminPinError, setAdminPinError] = useState<string | null>(null);

  // Quick Poster & Candidate Editor Modal State (Preserves 100% of existing votes)
  const [editingCandidatesPoll, setEditingCandidatesPoll] = useState<PollStation | null>(null);

  // Edit Poll Modal State
  const [editingPoll, setEditingPoll] = useState<PollStation | null>(null);
  const [editTheme, setEditTheme] = useState<PollTheme>('classic');
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editMaxVoters, setEditMaxVoters] = useState(100);
  const [editDurationHours, setEditDurationHours] = useState(24);
  const [editDurationTouched, setEditDurationTouched] = useState(false);
  const [editResultVisibility, setEditResultVisibility] = useState<ResultVisibility>('realtime');
  const [editIsPrivate, setEditIsPrivate] = useState(false);
  const [editAccessCode, setEditAccessCode] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editChoices, setEditChoices] = useState<
    Array<{ id?: string; title: string; subtitle: string; party: string; imageUrl?: string }>
  >([]);
  const [editError, setEditError] = useState<string | null>(null);

  // Political Warning Popup Modal
  const [politicalAlertModal, setPoliticalAlertModal] = useState<{
    detectedKeyword: string;
  } | null>(null);

  const editPoliticalCheck = useMemo(() => {
    if (!editingPoll) return { hasForbidden: false };
    const textsToCheck = [
      editTitle,
      editDesc,
      ...editChoices.map((c) => `${c.title} ${c.party} ${c.subtitle}`),
    ];
    return checkPoliticalContent(textsToCheck);
  }, [editingPoll, editTitle, editDesc, editChoices]);

  const handleCopyLink = (poll: PollStation, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    sounds.playClick();
    onCopyInviteLink(poll);
    setCopiedId(poll.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === poll.id ? null : prev));
    }, 2500);
  };

  const handleAddEditChoice = () => {
    if (editChoices.length >= 10) return;
    sounds.playClick();
    const nextNum = editChoices.length + 1;
    setEditChoices([
      ...editChoices,
      editTheme === 'cinema'
        ? {
            title: `상영 후보작 ${nextNum}`,
            subtitle: '작품 줄거리와 함께 보고 싶은 이유를 입력해 주세요.',
            party: '감독 · 장르',
          }
        : {
            title: `선택지 ${nextNum}`,
            subtitle: '상세 설명',
            party: `기호 ${nextNum}번`,
          },
    ]);
  };

  const handleRemoveEditChoice = (idx: number) => {
    if (editChoices.length <= 2) return;
    sounds.playClick();
    setEditChoices(editChoices.filter((_, i) => i !== idx));
  };

  const handleEditCandidatePosterChange = (idx: number, dataUrl: string | undefined) => {
    setEditError(null);
    setEditChoices((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, imageUrl: dataUrl } : item))
    );
  };

  // Join private poll via 4-digit participant code -> unlock & go straight to Screen B (avatar_entry)
  const handleJoinPrivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrivateCodeError(null);
    const code = privateCode.trim();
    if (!code) {
      setPrivateCodeError('4자리 코드를 입력해주세요.');
      return;
    }

    setIsSearchingCode(true);
    try {
      let matched = polls.find(
        (p) => p.category === 'private' && (p.accessCode === code || p.id === code)
      );

      if (!matched) {
        const remotePrivate = await findPrivatePollByAccessCode(code);
        if (remotePrivate) {
          matched = remotePrivate;
          setPolls((prev) => {
            const next = [remotePrivate, ...prev.filter((p) => p.id !== remotePrivate.id)];
            onPollsUpdated?.(next);
            return next;
          });
        }
      }

      if (matched) {
        sounds.playClick();
        onUnlockPrivatePoll(matched.id);
        setPrivateCodeError(null);
        setPrivateCode('');
        onSelectPollForEntry(matched);
      } else {
        sounds.playWarning();
        setPrivateCodeError('입장 코드가 일치하는 비공개 투표소를 찾을 수 없습니다.');
      }
    } finally {
      setIsSearchingCode(false);
    }
  };

  const handleAdminPinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminAuthModal) return;

    const targetPoll = adminAuthModal.poll;
    const inputPin = adminPinInput.trim();
    const correctPin = targetPoll.adminPin;

    const isAuthorized = correctPin
      ? inputPin === correctPin
      : isPollOwnerOrAdmin(targetPoll, authUserId);

    if (isAuthorized) {
      sounds.playClick();
      unlockPollAdminSession(targetPoll.id);

      if (adminAuthModal.type === 'delete') {
        deletePollAsync(targetPoll.id);
        setPolls((prev) => {
          const next = prev.filter((p) => p.id !== targetPoll.id);
          queueMicrotask(() => {
            onPollsUpdated?.(next);
          });
          return next;
        });
        setAdminAuthModal(null);
        setAdminPinInput('');
        setAdminPinError(null);
      } else {
        setAdminAuthModal(null);
        setAdminPinInput('');
        setAdminPinError(null);

        setEditingPoll(targetPoll);
        setEditTheme(normalizePollTheme(targetPoll.theme));
        setEditTitle(targetPoll.title);
        setEditDesc(targetPoll.description);
        setEditMaxVoters(targetPoll.maxVoters || 100);
        setEditDurationHours(targetPoll.durationHours || 24);
        setEditDurationTouched(false);
        setEditResultVisibility(normalizeResultVisibility(targetPoll.resultVisibility));
        setEditIsPrivate(targetPoll.category === 'private');
        setEditAccessCode(targetPoll.accessCode || '');
        setEditChoices(
          targetPoll.candidates.map((c) => ({
            id: c.id,
            title: c.title,
            subtitle: c.subtitle,
            party: c.party,
            imageUrl: c.imageUrl,
          }))
        );
        setEditError(null);
      }
    } else {
      sounds.playClick();
      setAdminPinError('개설자 관리 비밀번호가 일치하지 않습니다.');
    }
  };

  const handleEditPollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPoll || isSavingEdit) return;
    if (!editTitle.trim()) return;

    if (editIsPrivate && !/^\d{4}$/.test(editAccessCode.trim())) {
      sounds.playWarning();
      setEditError('비공개 투표소로 설정하려면 숫자 4자리 참여자 입장 코드를 입력해주세요.');
      return;
    }

    if (editPoliticalCheck.hasForbidden) {
      sounds.playClick();
      setEditError(
        `⚠️ 민감한 정치인 성명 또는 정치 키워드('${editPoliticalCheck.keyword}')는 사용할 수 없습니다. 일상·모임 주제로 작성해 주세요.`
      );
      setPoliticalAlertModal({
        detectedKeyword: editPoliticalCheck.keyword || '정치·선거',
      });
      return;
    }

    sounds.playClick();
    const colors = [
      'rose',
      'blue',
      'emerald',
      'amber',
      'purple',
      'indigo',
      'teal',
      'orange',
      'cyan',
      'pink',
    ];
    const hexes = [
      '#f43f5e',
      '#3b82f6',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#6366f1',
      '#14b8a6',
      '#f97316',
      '#06b6d4',
      '#ec4899',
    ];

    const usedCandidateIds = new Set<string>();
    const updatedCandidates: Candidate[] = editChoices.map((c, idx) => {
      const existingCandidate = c.id
        ? editingPoll.candidates.find((ec) => ec.id === c.id)
        : undefined;
      let candidateId = existingCandidate ? existingCandidate.id : `${editingPoll.id}-c${idx + 1}`;
      if (usedCandidateIds.has(candidateId)) {
        candidateId = `${editingPoll.id}-c${Date.now().toString(36)}-${idx + 1}`;
      }
      usedCandidateIds.add(candidateId);

      const defaultParty = editTheme === 'cinema' ? '시네마 추천작' : `기호 ${idx + 1}번`;
      return {
        id: candidateId,
        symbolNumber: idx + 1,
        party: c.party.trim() || defaultParty,
        title: c.title.trim() || `후보 ${idx + 1}`,
        subtitle: c.subtitle.trim() || (editTheme === 'cinema' ? '상영 후보작 줄거리' : '선택지 설명'),
        badgeColor: existingCandidate?.badgeColor || colors[idx % colors.length],
        accentBg: existingCandidate?.accentBg || hexes[idx % hexes.length],
        description: c.subtitle.trim() || '',
        votes: existingCandidate ? existingCandidate.votes : 0,
        ...(c.imageUrl ? { imageUrl: c.imageUrl } : {}),
        ...(existingCandidate?.imageCrop && c.imageUrl === existingCandidate.imageUrl
          ? { imageCrop: existingCandidate.imageCrop }
          : {}),
      };
    });

    const updatedExpiresAt = editDurationTouched
      ? Date.now() + editDurationHours * 3600 * 1000
      : editingPoll.expiresAt;

    if (updatedExpiresAt && updatedExpiresAt > Date.now()) {
      try {
        const raw = localStorage.getItem('vps_closed_polls_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && editingPoll.id in parsed) {
            delete parsed[editingPoll.id];
            localStorage.setItem('vps_closed_polls_v1', JSON.stringify(parsed));
          }
        }
      } catch {
        // ignore
      }
    }

    const updatedPoll: PollStation = {
      ...editingPoll,
      theme: editTheme,
      category: editIsPrivate ? 'private' : 'public',
      accessCode: editIsPrivate ? editAccessCode.trim() : undefined,
      title: editTitle.trim(),
      description: editDesc.trim(),
      maxVoters: Math.max(2, Math.min(100, Number(editMaxVoters) || 100)),
      durationHours: editDurationHours,
      expiresAt: updatedExpiresAt,
      resultVisibility: editResultVisibility,
      candidates: updatedCandidates,
    };

    setIsSavingEdit(true);
    try {
      await savePollAsync(updatedPoll);
      if (updatedPoll.category === 'private') {
        onUnlockPrivatePoll(updatedPoll.id);
      }
      setPolls((prev) => {
        const exists = prev.some((p) => p.id === updatedPoll.id);
        const next = exists
          ? prev.map((p) => (p.id === updatedPoll.id ? updatedPoll : p))
          : [updatedPoll, ...prev];
        queueMicrotask(() => {
          onPollsUpdated?.(next);
        });
        return next;
      });
      setEditingPoll(null);
      setEditDurationTouched(false);
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl px-3.5 py-4 sm:px-6 sm:py-5 text-slate-100 my-auto">
        {/* Header: 보트버스 (VOTEVERSE) Official Branding */}
        <div className="text-center mb-3.5 sm:mb-4">
          <div className="inline-flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-rose-500/10 border-2 border-rose-500/60 text-rose-500 mb-1.5 shadow-lg shadow-rose-950/40">
            <svg viewBox="0 0 64 64" className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true">
              <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" strokeWidth="4.5" />
              <path
                d="M32 15v34M32 32l14-7.5"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white leading-tight">
            보트버스 VOTEVERSE
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 font-medium">
            클릭 대신 발걸음으로, 우리가 만나는 3D 투표 광장
          </p>
        </div>

        {/* Polling Stations Lobby Tabs (Placed directly under header; zero avatar/nickname clutter) */}
        <div className="grid grid-cols-3 gap-1 sm:gap-1.5 bg-slate-800/80 p-1 rounded-xl mb-3.5 border border-slate-700/80">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setActiveTab('public');
            }}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
              activeTab === 'public'
                ? 'bg-sky-500 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>열린 광장</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setActiveTab('private');
            }}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
              activeTab === 'private'
                ? 'bg-sky-500 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>코드 입장</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setActiveTab('create');
            }}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5 shrink-0" />
            <span>+ 새 투표소</span>
          </button>
        </div>

        {/* Tab 1: Public & Official Polls List */}
        {activeTab === 'public' && (
          <div className="space-y-3 max-h-[58vh] sm:max-h-[56vh] overflow-y-auto pr-1">
            {polls
              .filter((p) => p.category !== 'private')
              .map((poll) => {
                const isCopied = copiedId === poll.id;
                const totalVotes = poll.candidates.reduce(
                  (s, c) => s + (Number(c.votes) || 0),
                  0
                );
                const liveCount = livePresenceCounts[poll.id] || 0;
                const isPermanent = isPollPermanent(poll);
                const isTimeClosed = isPollExpired(poll);
                const winnerSummary = getPollWinnerSummary(poll.candidates);
                const closedTimeText = formatClosedDateTimeKorean(poll.expiresAt);

                let channelBadge = '';
                let voterDetailText = '';
                let isFull = false;

                if (poll.isOfficial) {
                  const activeChannelIndex = computeOfficialStationNumber(totalVotes, liveCount);
                  const channelVotes = totalVotes % 100;
                  channelBadge = `제${activeChannelIndex}투표소`;
                  voterDetailText = `${channelBadge} • ${channelVotes} / 100명 (누적 ${totalVotes}명)`;
                  isFull = false;
                } else {
                  const maxCap = poll.maxVoters || 100;
                  isFull = totalVotes >= maxCap;
                  voterDetailText = `정원 ${maxCap}명`;
                }

                const remainingTimeStr = formatRemainingTime(poll.expiresAt, isPermanent);

                return (
                  <div
                    key={poll.id}
                    className={`px-3.5 py-3.5 sm:p-4 rounded-xl border text-left transition-colors flex flex-col gap-2.5 ${
                      isTimeClosed
                        ? 'bg-slate-800/55 border-slate-700/80 hover:border-slate-600'
                        : 'bg-slate-800/45 border-slate-700/70 hover:border-slate-500/90'
                    }`}
                  >
                    {/* Top Row: Category & Status Info + Creator Controls */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
                        {poll.isOfficial ? (
                          <span className="inline-flex items-center gap-1 text-sky-300 whitespace-nowrap shrink-0">
                            <Layers className="w-3 h-3 text-sky-400 shrink-0" />
                            <span>공식 ({channelBadge})</span>
                          </span>
                        ) : (
                          <span className="text-purple-300 whitespace-nowrap shrink-0">
                            사용자 개설
                          </span>
                        )}

                        {isTimeClosed ? (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-rose-300 font-extrabold whitespace-nowrap shrink-0">
                              🏁 투표 마감 · 개표 완료
                            </span>
                          </>
                        ) : isPermanent ? (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-emerald-300 whitespace-nowrap shrink-0">
                              상시 운영
                            </span>
                          </>
                        ) : isFull ? (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-rose-300 whitespace-nowrap shrink-0">
                              정원 마감 (결과 열람)
                            </span>
                          </>
                        ) : null}

                        {poll.theme === 'cinema' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-amber-300 font-extrabold whitespace-nowrap shrink-0">
                              🎬 시네마 특별관
                            </span>
                          </>
                        )}

                        {isPhotoPollCandidates(poll.candidates) && poll.theme !== 'cinema' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-amber-200 whitespace-nowrap shrink-0">
                              포토 투표소
                            </span>
                          </>
                        )}

                        {normalizeResultVisibility(poll.resultVisibility) === 'after_close' &&
                          !isTimeClosed && (
                            <>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-amber-300 whitespace-nowrap shrink-0">
                                마감 후 공개
                              </span>
                            </>
                          )}
                      </div>

                      {poll.isCustom && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              sounds.playClick();
                              setAdminAuthModal({ type: 'edit', poll });
                              setAdminPinInput('');
                              setAdminPinError(null);
                            }}
                            title="개설자 관리 비밀번호로 수정"
                            className="p-1.5 rounded-lg bg-slate-700/70 hover:bg-sky-600 text-slate-300 hover:text-white transition cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              sounds.playClick();
                              setAdminAuthModal({ type: 'delete', poll });
                              setAdminPinInput('');
                              setAdminPinError(null);
                            }}
                            title="개설자 관리 비밀번호로 삭제"
                            className="p-1.5 rounded-lg bg-slate-700/70 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Full-Width Title & Description */}
                    <div className="w-full space-y-1">
                      <h3 className="text-sm sm:text-base font-extrabold text-white whitespace-normal break-keep break-words leading-snug">
                        {poll.title}
                      </h3>
                      <p className="text-xs text-slate-400 whitespace-normal break-keep break-words leading-snug">
                        {poll.description}
                      </p>
                    </div>

                    {/* Photo Poll / Cinema Poster Full Preview Grid */}
                    {(isPhotoPollCandidates(poll.candidates) || poll.theme === 'cinema') && (
                      <div
                        className={
                          poll.theme === 'cinema'
                            ? poll.candidates.length <= 4
                              ? 'grid grid-cols-4 gap-2.5 pt-0.5'
                              : 'grid grid-cols-4 sm:grid-cols-6 gap-2 pt-0.5'
                            : poll.candidates.length <= 4
                            ? 'grid grid-cols-4 gap-2 pt-0.5'
                            : 'grid grid-cols-4 sm:grid-cols-8 gap-1.5 pt-0.5'
                        }
                      >
                        {poll.candidates.map((cand) => {
                          const getShortLabel = (title: string): string => {
                            if (poll.theme === 'cinema') {
                              return title.trim();
                            }
                            if (title.includes('김치찌개')) return '김치찌개';
                            if (title.includes('돈가스') || title.includes('돈까스')) return '돈가스';
                            if (title.includes('연어') && title.includes('포케')) return '연어포케';
                            if (title.includes('국밥')) return '국밥';
                            if (title.includes('삼겹살')) return '삼겹살';
                            if (title.includes('치킨') || title.includes('치맥')) return '치맥';
                            if (title.includes('모듬회')) return '모듬회';
                            if (title.includes('스테이크')) return '스테이크';
                            return title.split('(')[0].trim() || title;
                          };
                          const shortLabel = getShortLabel(cand.title);
                          return (
                            <div
                              key={cand.id}
                              title={cand.title}
                              className="flex flex-col items-center gap-1 min-w-0"
                            >
                              <CandidateThumbnail
                                candidate={cand}
                                isCinema={poll.theme === 'cinema'}
                                className={
                                  poll.theme === 'cinema'
                                    ? 'aspect-[2/3] w-full rounded-md overflow-hidden border border-amber-400/55 shadow-sm'
                                    : 'aspect-square w-full rounded-lg overflow-hidden border border-slate-600/80'
                                }
                              />
                              <span
                                className={`${
                                  poll.candidates.length <= 4
                                    ? 'text-[10.5px] sm:text-xs font-bold text-slate-200'
                                    : 'text-[9.5px] sm:text-[10px] font-semibold text-slate-300'
                                } leading-tight text-center whitespace-normal break-keep line-clamp-2 w-full`}
                              >
                                {shortLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Closed Poll Final Winner Summary Box + Official Docs PNG Trigger */}
                    {isTimeClosed && (
                      <div className="px-3 py-2 rounded-lg bg-slate-900/85 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-start gap-1.5 text-[11px] min-w-0">
                          <Award className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5 min-w-0">
                            {winnerSummary.hasVotes ? (
                              <span className="text-emerald-300 font-bold whitespace-normal break-keep break-words leading-snug block">
                                최종 결과 · {winnerSummary.summaryText}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-semibold whitespace-normal break-keep break-words leading-snug block">
                                최종 결과 · 투표 없음 (0표)
                              </span>
                            )}
                            {poll.expiresAt && (
                              <span className="text-[10px] text-rose-300/90 font-semibold block tabular-nums">
                                마감: {closedTimeText}
                              </span>
                            )}
                          </div>
                        </div>
                        {onOpenResultsDirect && (
                          <button
                            type="button"
                            onClick={() => {
                              sounds.playClick();
                              onOpenResultsDirect(poll, true);
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold whitespace-nowrap transition cursor-pointer shrink-0 self-end sm:self-auto"
                          >
                            <Trophy className="w-3 h-3 text-amber-300 shrink-0" />
                            <span>당선증·공고문 저장</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Meta Stats + Explicit Card Action Row */}
                    <div className="pt-2 border-t border-slate-700/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] flex-wrap tabular-nums">
                        <span className="font-bold text-emerald-300 whitespace-nowrap shrink-0">
                          🟢 현재 접속 {liveCount}명
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-bold text-sky-200 whitespace-nowrap shrink-0">
                          🗳️ {poll.isOfficial ? voterDetailText : `누적 투표 ${totalVotes}명`}
                        </span>
                        {!poll.isOfficial && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-400 whitespace-nowrap shrink-0">
                              {voterDetailText}
                            </span>
                          </>
                        )}
                        {!isPermanent && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${
                                isTimeClosed ? 'text-rose-300' : 'text-amber-300/90'
                              }`}
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>
                                {isTimeClosed
                                  ? closedTimeText
                                  : poll.expiresAt
                                  ? `${remainingTimeStr} (${formatScheduledDeadlineKorean(
                                      poll.expiresAt
                                    )})`
                                  : remainingTimeStr}
                              </span>
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                        {!isProtectedOfficialPoll(poll) &&
                          (isPollOwnerOrAdmin(poll, authUserId) || Boolean(poll.adminPin)) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sounds.playClick();
                                setEditingCandidatesPoll(poll);
                              }}
                              title="득표수 초기화 없이 포스터 및 후보 정보 수정"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 hover:text-white text-[11px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer"
                            >
                              <span aria-hidden="true">🖼️</span>
                              <span>포스터·후보 수정</span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={(e) => handleCopyLink(poll, e)}
                          title="이 투표소로 직행하는 초대 링크 복사"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 border border-slate-600 text-slate-200 hover:text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-emerald-300">복사됨</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <span>초대 링크 복사</span>
                            </>
                          )}
                        </button>

                        {onOpenResultsDirect && (
                          <button
                            type="button"
                            onClick={() => {
                              sounds.playClick();
                              onOpenResultsDirect(poll);
                            }}
                            title="개표결과 및 방명록 바로보기"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-700/80 hover:bg-slate-600 border border-slate-600 text-slate-200 hover:text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                          >
                            <BarChart3 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                            <span>
                              {normalizeResultVisibility(poll.resultVisibility) === 'after_close' &&
                              !isTimeClosed
                                ? '봉인 현황'
                                : '개표결과'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            sounds.playClick();
                            onSelectPollForEntry(poll);
                          }}
                          className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-md transition active:scale-95 cursor-pointer ${
                            isTimeClosed
                              ? 'bg-emerald-600 hover:bg-emerald-500'
                              : 'bg-sky-500 hover:bg-sky-400'
                          }`}
                        >
                          <span>{isTimeClosed ? '개표 참관 입장' : '투표소 입장'}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )}

        {/* Tab 2: Private Poll Code Entrance */}
        {activeTab === 'private' && (
          <div className="bg-slate-800/45 border border-slate-700/70 rounded-xl p-4 max-h-[58vh] overflow-y-auto">
            <form onSubmit={handleJoinPrivate} className="space-y-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-slate-100">
                  모임 전용 비공개 투표소 코드 입장
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                개설자에게 전달받은 4자리 참여 입장 코드를 입력하면 해당 투표소 전용 아바타 입장 화면으로 바로 이동합니다.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={privateCode}
                  onChange={(e) => setPrivateCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="4자리 숫자 코드 입력 (예: 1234)"
                  className="flex-1 px-3.5 py-2.5 bg-slate-950 border border-slate-600 rounded-lg text-white font-mono text-sm tracking-widest focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={isSearchingCode}
                  className="px-4 py-2.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white font-bold text-xs rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isSearchingCode ? '조회 중...' : '코드로 입장 →'}
                </button>
              </div>

              {privateCodeError && (
                <p className="text-xs text-rose-400 font-semibold">{privateCodeError}</p>
              )}
            </form>

            {/* Known Private Polls List */}
            <div className="mt-4 pt-3.5 border-t border-slate-700/60">
              <span className="text-[11px] text-slate-400 font-bold">비공개 투표소 목록</span>
              <div className="mt-2 space-y-2">
                {polls.filter((p) => p.category === 'private').length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    이 브라우저에 등록되거나 조회된 비공개 투표소가 없습니다. 위 입력창에 4자리 코드를 입력해 주세요.
                  </p>
                ) : (
                  polls
                    .filter((p) => p.category === 'private')
                    .map((p) => {
                      const isOwner = isPollOwnerOrAdmin(p, authUserId);
                      const isUnlocked = unlockedPrivatePollIds.has(p.id) || isOwner;
                      const isCopied = copiedId === p.id;
                      const totalVotes = p.candidates.reduce(
                        (s, c) => s + (Number(c.votes) || 0),
                        0
                      );
                      const liveCount = livePresenceCounts[p.id] || 0;
                      const maxCap = p.maxVoters || 100;
                      const isTimeClosed = isPollExpired(p);
                      const remainingStr = formatRemainingTime(p.expiresAt, isPollPermanent(p));
                      const closedTimeStr = formatClosedDateTimeKorean(p.expiresAt);
                      const winnerSummary = getPollWinnerSummary(p.candidates);

                      return (
                        <div
                          key={p.id}
                          className="px-3.5 py-3 rounded-xl border bg-slate-900/60 border-slate-700/80 text-xs flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              {isUnlocked ? (
                                <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                              )}
                              <div className="space-y-0.5 min-w-0">
                                <span className="font-bold text-white whitespace-normal break-keep break-words leading-snug block">
                                  {p.theme === 'cinema' && (
                                    <span className="text-amber-300 mr-1.5">🎬 시네마 특별관 ·</span>
                                  )}
                                  {p.title}
                                </span>
                                {p.description && (
                                  <span className="text-[11px] text-slate-400 whitespace-normal break-keep break-words leading-snug block">
                                    {p.description}
                                  </span>
                                )}
                              </div>
                            </div>

                            {p.isCustom && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    sounds.playClick();
                                    setAdminAuthModal({ type: 'edit', poll: p });
                                    setAdminPinInput('');
                                    setAdminPinError(null);
                                  }}
                                  title="개설자 관리 비밀번호로 수정"
                                  className="p-1 rounded bg-slate-800 hover:bg-sky-600 text-slate-300 hover:text-white transition cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    sounds.playClick();
                                    setAdminAuthModal({ type: 'delete', poll: p });
                                    setAdminPinInput('');
                                    setAdminPinError(null);
                                  }}
                                  title="개설자 관리 비밀번호로 삭제"
                                  className="p-1 rounded bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          {isTimeClosed && isUnlocked && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-emerald-500/30 text-[11px] text-emerald-300 font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span className="whitespace-normal break-keep break-words leading-snug">
                                최종 결과 · {winnerSummary.summaryText} ({totalVotes}/{maxCap}명 참여)
                              </span>
                              {onOpenResultsDirect && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    sounds.playClick();
                                    onOpenResultsDirect(p, true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 self-end sm:self-auto"
                                >
                                  <Trophy className="w-2.5 h-2.5 shrink-0" />
                                  <span>당선증·공고문</span>
                                </button>
                              )}
                            </div>
                          )}

                          <div className="pt-1.5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap text-[11px] tabular-nums">
                              <span className="text-emerald-300 font-bold whitespace-nowrap">
                                🟢 현재 접속 {liveCount}명
                              </span>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-sky-300 font-bold whitespace-nowrap">
                                🗳️ 누적 투표 {totalVotes}명
                              </span>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span
                                className={`whitespace-nowrap ${
                                  isTimeClosed
                                    ? 'text-rose-300 font-semibold'
                                    : 'text-amber-300/85'
                                }`}
                              >
                                {isTimeClosed ? closedTimeStr : remainingStr}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {!isProtectedOfficialPoll(p) &&
                                (isOwner || Boolean(p.adminPin)) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      sounds.playClick();
                                      setEditingCandidatesPoll(p);
                                    }}
                                    title="득표수 초기화 없이 포스터 및 후보 정보 수정"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 hover:text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    <span aria-hidden="true">🖼️</span>
                                    <span>포스터·후보 수정</span>
                                  </button>
                                )}

                              <button
                                type="button"
                                onClick={(e) => handleCopyLink(p, e)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                    <span className="text-emerald-300">복사됨</span>
                                  </>
                                ) : (
                                  <>
                                    <Link2 className="w-3 h-3 text-amber-300 shrink-0" />
                                    <span>초대 링크 복사</span>
                                  </>
                                )}
                              </button>

                              {onOpenResultsDirect && isUnlocked && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    sounds.playClick();
                                    onOpenResultsDirect(p);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  개표결과
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  sounds.playClick();
                                  onSelectPollForEntry(p);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <span>투표소 입장</span>
                                <ArrowRight className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Create New Poll Station Form */}
        {activeTab === 'create' && (
          <CreatePollModal
            onCreated={(createdPoll) => {
              setPolls((prev) => {
                const next = [createdPoll, ...prev.filter((p) => p.id !== createdPoll.id)];
                onPollsUpdated?.(next);
                return next;
              });
              if (createdPoll.category === 'private') {
                onUnlockPrivatePoll(createdPoll.id);
              }
              onSelectPollForEntry(createdPoll);
            }}
            onPoliticalAlert={(detectedKeyword) => {
              setPoliticalAlertModal({ detectedKeyword });
            }}
          />
        )}

        {/* Beta Service & Non-Election Disclaimer Box */}
        <div className="mt-3.5 p-2 rounded-xl bg-slate-800/80 border border-slate-700/80 text-center">
          <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
            {BETA_DISCLAIMER_TEXT}
          </p>
        </div>
      </div>

      {/* Admin PIN Verification Modal (for Edit / Delete) */}
      {adminAuthModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="relative w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl text-slate-100">
            <button
              onClick={() => {
                setAdminAuthModal(null);
                setAdminPinInput('');
                setAdminPinError(null);
              }}
              className="absolute top-3.5 right-3.5 p-1 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 mb-3">
              <div
                className={`p-2 rounded-xl ${
                  adminAuthModal.type === 'delete'
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'bg-sky-500/20 text-sky-400'
                }`}
              >
                {adminAuthModal.type === 'delete' ? (
                  <Trash2 className="w-5 h-5" />
                ) : (
                  <Pencil className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {adminAuthModal.type === 'delete'
                    ? '투표소 삭제 확인'
                    : '투표소 수정 권한 확인'}
                </h3>
                <p className="text-[11px] text-slate-400 whitespace-normal break-keep break-words leading-snug">
                  {adminAuthModal.poll.title}
                </p>
              </div>
            </div>

            <form onSubmit={handleAdminPinSubmit} className="space-y-3">
              <p className="text-xs text-slate-300">
                개설 시 설정했던 <strong>개설자 관리 비밀번호(4자리)</strong>를 입력하세요.
              </p>

              <div>
                <input
                  type="password"
                  maxLength={4}
                  autoFocus
                  required
                  value={adminPinInput}
                  onChange={(e) => setAdminPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="관리 비밀번호 4자리"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-600 rounded-lg text-center font-mono text-base font-bold text-white tracking-widest focus:outline-none focus:border-sky-500"
                />
                {adminPinError && (
                  <p className="text-[11px] text-rose-400 font-semibold mt-1">{adminPinError}</p>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdminAuthModal(null);
                    setAdminPinInput('');
                    setAdminPinError(null);
                  }}
                  className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-lg transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className={`flex-1 py-2 font-bold text-xs rounded-lg transition cursor-pointer text-white ${
                    adminAuthModal.type === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  {adminAuthModal.type === 'delete' ? '삭제 확인' : '수정창 열기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Poll Modal Form */}
      {editingPoll && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-5 shadow-2xl text-slate-100 my-auto max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setEditingPoll(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-4">
              <Pencil className="w-5 h-5 text-sky-400" />
              <h2 className="text-base sm:text-lg font-bold text-white">투표소 안건 내용 수정</h2>
            </div>

            {(editPoliticalCheck.hasForbidden || editError) && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-950/90 border border-rose-500/70 text-rose-200 text-xs font-semibold flex items-center gap-2 animate-in fade-in duration-150">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  {editPoliticalCheck.hasForbidden
                    ? `⚠️ 민감한 정치인 성명 또는 정치 키워드('${editPoliticalCheck.keyword}')는 사용할 수 없습니다. 일상·모임 주제로 작성해 주세요.`
                    : editError}
                </span>
              </div>
            )}

            <form onSubmit={handleEditPollSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 bg-slate-800/70 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setEditTheme('classic');
                  }}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    editTheme === 'classic'
                      ? 'bg-amber-500/25 text-amber-100 border border-amber-400/70'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🏛️ 기본 원목 투표소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setEditTheme('cinema');
                  }}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    editTheme === 'cinema'
                      ? 'bg-rose-900/60 text-amber-200 border border-amber-400/70'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🎬 시네마 영화관 투표소
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  안건 제목 *
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-white text-xs focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  안건 상세 설명
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-white text-xs focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-2.5 flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-300">
                  최대 참여 인원 (2~100명)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={editMaxVoters}
                    onChange={(e) =>
                      setEditMaxVoters(Math.max(2, Math.min(100, Number(e.target.value) || 2)))
                    }
                    className="w-14 px-1.5 py-0.5 bg-slate-900 border border-slate-600 rounded text-center text-xs font-bold text-emerald-400"
                  />
                  <span className="text-xs text-slate-400">명</span>
                </div>
              </div>

              <PollDurationSelector
                durationHours={editDurationHours}
                existingExpiresAt={editingPoll.expiresAt}
                isModified={editDurationTouched}
                onChange={(hrs) => {
                  setEditDurationHours(hrs);
                  setEditDurationTouched(true);
                }}
                onResetToExisting={() => {
                  setEditDurationHours(editingPoll.durationHours || 24);
                  setEditDurationTouched(false);
                }}
              />

              <ResultVisibilitySelector
                value={editResultVisibility}
                onChange={setEditResultVisibility}
              />

              {/* Private 4-Digit Access Code Toggle & Input */}
              <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editIsPrivate}
                      onChange={(e) => {
                        sounds.playClick();
                        const checked = e.target.checked;
                        setEditIsPrivate(checked);
                        setEditError(null);
                        if (checked && !editAccessCode) {
                          setEditAccessCode(String(Math.floor(1000 + Math.random() * 9000)));
                        }
                      }}
                      className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer"
                    />
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>비공개 투표소로 운영 (4자리 입장 코드)</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {editIsPrivate ? '코드 입력 후 입장' : '열린 광장 전체 공개'}
                  </span>
                </div>

                {editIsPrivate && (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="숫자 4자리 (예: 2026)"
                      value={editAccessCode}
                      onChange={(e) => {
                        setEditError(null);
                        setEditAccessCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                      }}
                      className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-amber-500/60 rounded-lg text-amber-300 font-mono font-bold text-xs tracking-widest focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        setEditError(null);
                        setEditAccessCode(String(Math.floor(1000 + Math.random() * 9000)));
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                    >
                      <Dices className="w-3.5 h-3.5 text-amber-400" />
                      무작위 생성
                    </button>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
                  <label className="block text-[11px] font-bold text-slate-300">
                    {editTheme === 'cinema'
                      ? `상영 후보작 및 포스터 목록 (${editChoices.length}/10)`
                      : `후보 선택지 및 사진 목록 (${editChoices.length}/10)`}
                  </label>
                  {editChoices.length < 10 ? (
                    <button
                      type="button"
                      onClick={handleAddEditChoice}
                      className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 font-semibold cursor-pointer active:scale-95 transition"
                    >
                      <Plus className="w-3 h-3" />{' '}
                      {editTheme === 'cinema' ? '상영작 추가' : '선택지 추가'}
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">
                      최대 10개까지 등록할 수 있습니다
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 mb-2">
                  💡 포스터 영역을 클릭하고 <strong className="text-amber-300">Ctrl+V</strong>를 누르거나 이미지 파일(.webp, .jpg, .png)을 드래그하면 실제 포스터로 즉시 교체됩니다.
                </p>
                <div className="max-h-80 overflow-y-auto pr-1 space-y-2.5">
                  {editChoices.map((c, idx) => (
                    <div
                      key={c.id || idx}
                      onPaste={async (e) => {
                        const file = extractImageFileFromDataTransfer(e.clipboardData);
                        if (!file) return;
                        e.preventDefault();
                        e.stopPropagation();
                        try {
                          const compressed =
                            editTheme === 'cinema'
                              ? await compressImageFileToDataUrl(
                                  file,
                                  320,
                                  0.8,
                                  480,
                                  'contain',
                                  '#141722'
                                )
                              : await compressImageFileToDataUrl(file, 240, 0.72);
                          sounds.playClick();
                          handleEditCandidatePosterChange(idx, compressed);
                        } catch (err: any) {
                          setEditError(err?.message || '이미지를 붙여넣는 중 오류가 발생했습니다.');
                        }
                      }}
                      className={`p-2.5 rounded-xl border space-y-2 ${
                        editTheme === 'cinema'
                          ? 'bg-slate-950/65 border-amber-500/30'
                          : 'bg-slate-800/55 border-slate-700/80'
                      }`}
                    >
                      <div className="flex gap-1.5 items-center">
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                            editTheme === 'cinema'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          required
                          value={c.title}
                          placeholder={editTheme === 'cinema' ? '영화 제목 (개봉연도)' : '후보명'}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditChoices((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                            );
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1 bg-slate-900 border border-slate-700 rounded text-white text-xs font-bold focus:outline-none focus:border-sky-500"
                        />
                        <input
                          type="text"
                          value={c.party}
                          placeholder={editTheme === 'cinema' ? '감독 · 장르' : '정당·구분'}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditChoices((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, party: val } : item))
                            );
                          }}
                          className="w-28 sm:w-36 px-2 py-1 bg-slate-900 border border-slate-700 rounded text-amber-200/90 text-[11px] focus:outline-none focus:border-amber-400"
                        />
                        {editChoices.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveEditChoice(idx)}
                            className="p-1 text-slate-500 hover:text-rose-400 transition cursor-pointer shrink-0"
                            title="선택지 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {editTheme === 'cinema' ? (
                        <textarea
                          rows={2}
                          value={c.subtitle}
                          placeholder="영화 줄거리 및 모임에서 함께 보고 싶은 이유"
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditChoices((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, subtitle: val } : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-slate-200 text-xs leading-relaxed resize-none focus:outline-none focus:border-amber-400"
                        />
                      ) : (
                        <input
                          type="text"
                          value={c.subtitle}
                          placeholder="후보 한줄 공약 · 상세 설명"
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditChoices((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, subtitle: val } : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1 bg-slate-900 border border-slate-700 rounded text-slate-300 text-xs focus:outline-none focus:border-sky-500"
                        />
                      )}

                      <CandidatePosterInput
                        imageUrl={c.imageUrl}
                        pollTheme={editTheme}
                        candidateIndex={idx}
                        onImageChange={(dataUrl) => handleEditCandidatePosterChange(idx, dataUrl)}
                        onError={(msg) => setEditError(msg)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {editPoliticalCheck.hasForbidden && (
                <div className="flex items-center gap-1.5 p-2 rounded-lg bg-rose-950/80 border border-rose-500/60 text-rose-300 text-[11px] font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>
                    민감한 정치인 성명 또는 정치 키워드('{editPoliticalCheck.keyword}')가 포함되어 있어 저장할 수 없습니다.
                  </span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPoll(null)}
                  className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs rounded-lg transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit || editPoliticalCheck.hasForbidden || !editTitle.trim()}
                  className={`flex-1 py-2 font-bold text-xs rounded-lg transition flex items-center justify-center gap-1.5 ${
                    isSavingEdit || editPoliticalCheck.hasForbidden || !editTitle.trim()
                      ? 'bg-slate-800 text-slate-500 border border-slate-700/60 cursor-not-allowed opacity-80'
                      : 'bg-sky-600 hover:bg-sky-500 text-white cursor-pointer shadow-md active:scale-98'
                  }`}
                >
                  {editPoliticalCheck.hasForbidden
                    ? `수정 불가 ('${editPoliticalCheck.keyword}')`
                    : isSavingEdit
                    ? '저장 및 포스터 반영 중...'
                    : '수정 내용 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Political Keyword Alert Popup Modal */}
      {politicalAlertModal && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="relative w-full max-w-md bg-slate-900 border-2 border-rose-500/70 rounded-2xl p-6 shadow-2xl text-slate-100 text-center animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
              <AlertTriangle className="w-7 h-7 text-rose-400" />
            </div>

            <h3 className="text-base sm:text-lg font-black text-white mb-2">
              정치인 성명 및 선거 키워드 사용 제한 안내
            </h3>

            <div className="p-3.5 bg-rose-950/60 border border-rose-500/40 rounded-xl mb-4 text-left space-y-1.5">
              <p className="text-xs font-bold text-rose-200">
                정치적 중립 및 일상 모의투표 목적에 맞지 않는 단어가 포함되어 있습니다.
              </p>
              <p className="text-xs text-slate-300">
                감지된 금칙어:{' '}
                <strong className="text-rose-400 font-mono bg-rose-900/50 px-1.5 py-0.5 rounded">
                  '{politicalAlertModal.detectedKeyword}'
                </strong>
              </p>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed mb-5">
              ※ [BETA] 본 서비스는 점심 메뉴, 회식 장소, 동아리 취향 조사 등 일상 속 건전한 의사결정 및 투표 절차 체험을 위한 시스템입니다. 민감한 정치인 성명 및 정치·선거 관련 주제는 개설하거나 수정할 수 없습니다.
            </p>

            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setPoliticalAlertModal(null);
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-bold text-xs shadow-lg shadow-rose-600/30 transition cursor-pointer active:scale-98"
            >
              확인 및 내용 수정하기
            </button>
          </div>
        </div>
      )}
      {/* Lossless Poster & Candidate Editor Modal (Preserves 100% of existing DB vote counts) */}
      {editingCandidatesPoll && (
        <EditCandidatesModal
          poll={editingCandidatesPoll}
          authUserId={authUserId}
          onSaved={(updatedCandidates) => {
            const targetId = editingCandidatesPoll.id;
            setPolls((prev) => {
              const next = prev.map((item) =>
                item.id === targetId ? { ...item, candidates: updatedCandidates } : item
              );
              queueMicrotask(() => {
                onPollsUpdated?.(next);
              });
              return next;
            });
            setEditingCandidatesPoll(null);
          }}
          onClose={() => setEditingCandidatesPoll(null)}
        />
      )}
    </div>
  );
};

export const PollLobbyModal = AvatarSelectModal;
