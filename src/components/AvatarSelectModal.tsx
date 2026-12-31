import React, { useState, useEffect, useMemo } from 'react';
import {
  PollStation,
  Candidate,
  normalizeResultVisibility,
  normalizePollTheme,
  isPhotoPollCandidates,
  isDeletedImageSentinel,
  sanitizeCandidateImageUrl,
  isUnlimitedMaxVoters,
} from '../types';
import { sounds } from '../sound';
import {
  getAllPolls,
  BETA_DISCLAIMER_TEXT,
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
  isPollOwnerOrAdmin,
  isProtectedOfficialPoll,
  findPrivatePollByAccessCode,
  RealtimeOptionUpdatePayload,
} from '../lib/voteverseBackend';
import { CreatePollModal } from './CreatePollModal';
import {
  Lock,
  Unlock,
  PlusCircle,
  Link2,
  Check,
  Users,
  ArrowRight,
  AlertTriangle,
  Clock,
  Layers,
  BarChart3,
  Award,
  Trophy,
} from 'lucide-react';

export interface PollLobbyModalProps {
  externalPolls?: PollStation[];
  authUserId?: string | null;
  isMasterAdmin?: boolean;
  onToggleMasterAdmin?: () => void;
  onOpenPollManage?: (poll: PollStation) => void;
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
  isMasterAdmin = false,
  onToggleMasterAdmin,
  onOpenPollManage,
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
  const [selectedPollId, setSelectedPollId] = useState<string>(() => {
    const initial = (externalPolls && externalPolls.length > 0 ? externalPolls : getAllPolls()).filter(
      (p) => !isRemovedOfficialPoll(p) && p.category !== 'private'
    );
    return initial[0]?.id || '';
  });

  useEffect(() => {
    if (externalPolls && externalPolls.length > 0) {
      setPolls(externalPolls.filter((p) => !isRemovedOfficialPoll(p)));
    }
  }, [externalPolls]);

  const publicPolls = useMemo(
    () => polls.filter((p) => p.category !== 'private'),
    [polls]
  );
  const privatePolls = useMemo(
    () => polls.filter((p) => p.category === 'private'),
    [polls]
  );

  // Keep selectedPollId synced to an active visible poll in the current tab
  useEffect(() => {
    if (activeTab === 'public') {
      if (!publicPolls.some((p) => p.id === selectedPollId)) {
        setSelectedPollId(publicPolls[0]?.id || '');
      }
    } else if (activeTab === 'private') {
      if (privatePolls.length > 0 && !privatePolls.some((p) => p.id === selectedPollId)) {
        setSelectedPollId(privatePolls[0]?.id || '');
      }
    }
  }, [activeTab, publicPolls, privatePolls, selectedPollId]);

  const selectedPoll = useMemo(() => {
    if (activeTab === 'public') {
      return publicPolls.find((p) => p.id === selectedPollId) || publicPolls[0] || null;
    }
    if (activeTab === 'private') {
      return privatePolls.find((p) => p.id === selectedPollId) || null;
    }
    return null;
  }, [activeTab, publicPolls, privatePolls, selectedPollId]);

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
      const isImgDeleted = payload.hasImageField && isDeletedImageSentinel(payload.imageUrl);
      const nextImg = payload.hasImageField
        ? sanitizeCandidateImageUrl(payload.imageUrl)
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
          ? {
              imageUrl: nextImg,
              ...(isImgDeleted || nextImg ? { imageCrop: undefined } : {}),
            }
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
            candidates: p.candidates.map((c) => mergeRealtimeOption(c, payload)),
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
          const next = prev.map((p) =>
            p.id === pollId ? { ...p, isPermanent: false, expiresAt } : p
          );
          queueMicrotask(() => {
            if (isMounted) onPollsUpdated?.(next);
          });
          return next;
        });
      },
      (pollId, updatedCandidates, pollMeta) => {
        if (!isMounted) return;
        setPolls((prev) => {
          const next = prev.map((p) => {
            if (p.id !== pollId) return p;
            const nextPerm =
              typeof pollMeta?.isPermanent === 'boolean' ? pollMeta.isPermanent : p.isPermanent;
            const nextExpires = nextPerm
              ? undefined
              : pollMeta?.expiresAt === null
              ? undefined
              : typeof pollMeta?.expiresAt === 'number'
              ? pollMeta.expiresAt
              : p.expiresAt;
            return {
              ...p,
              ...(pollMeta?.title !== undefined ? { title: pollMeta.title } : {}),
              ...(pollMeta?.description !== undefined
                ? { description: pollMeta.description }
                : {}),
              ...(pollMeta?.theme ? { theme: normalizePollTheme(pollMeta.theme, p.id) } : {}),
              ...(pollMeta?.category ? { category: pollMeta.category } : {}),
              ...(typeof pollMeta?.maxVoters === 'number'
                ? { maxVoters: pollMeta.maxVoters }
                : {}),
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
          });
          queueMicrotask(() => {
            if (isMounted) onPollsUpdated?.(next);
          });
          return next;
        });
      },
      (pollId, zeroedCandidates) => {
        if (!isMounted) return;
        setPolls((prev) => {
          const next = prev.map((p) =>
            p.id === pollId ? { ...p, candidates: zeroedCandidates } : p
          );
          queueMicrotask(() => {
            if (isMounted) onPollsUpdated?.(next);
          });
          return next;
        });
      },
      (pollId, schedule) => {
        if (!isMounted) return;
        setPolls((prev) => {
          const next = prev.map((p) =>
            p.id === pollId
              ? {
                  ...p,
                  isPermanent: schedule.isPermanent,
                  expiresAt: schedule.isPermanent
                    ? undefined
                    : typeof schedule.expiresAt === 'number'
                    ? schedule.expiresAt
                    : undefined,
                  ...(typeof schedule.durationHours === 'number'
                    ? { durationHours: schedule.durationHours }
                    : {}),
                }
              : p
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

  // Political Warning Popup Modal (triggered from CreatePollModal)
  const [politicalAlertModal, setPoliticalAlertModal] = useState<{
    detectedKeyword: string;
  } | null>(null);

  const handleCopyLink = (poll: PollStation, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    sounds.playClick();
    onCopyInviteLink(poll);
    setCopiedId(poll.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === poll.id ? null : prev));
    }, 2500);
  };

  // Join private poll via 4-digit participant code -> unlock & enter 3D room avatar popup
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

  const isSelectedPollClosed = selectedPoll ? isPollExpired(selectedPoll) : false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-hidden">
      <div className="relative w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl text-slate-100">
        {/* Top Fixed Header & Tabs (shrink-0) */}
        <div className="shrink-0 px-3.5 pt-3.5 pb-2.5 sm:px-6 sm:pt-4 sm:pb-3 border-b border-slate-800/80">
          <div className="flex items-center justify-center gap-2.5 mb-2.5">
            <div className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-500/10 border-2 border-rose-500/60 text-rose-500 shadow-md shadow-rose-950/40 shrink-0">
              <svg viewBox="0 0 64 64" className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true">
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
            <div className="text-left">
              <h1 className="text-base sm:text-xl font-black tracking-tight text-white leading-tight">
                보트버스 VOTEVERSE
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-300 font-medium">
                클릭 대신 발걸음으로, 우리가 만나는 3D 투표 광장
              </p>
            </div>
          </div>

          {/* Polling Stations Lobby Tabs */}
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 bg-slate-800/80 p-1 rounded-xl border border-slate-700/80">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setActiveTab('public');
              }}
              className={`flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
              className={`flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
              className={`flex items-center justify-center gap-1 sm:gap-1.5 py-1.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeTab === 'create'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span>+ 새 투표소</span>
            </button>
          </div>
        </div>

        {/* Middle Scrollable Content Area ONLY (flex-1 min-h-0 overflow-y-auto) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 sm:px-6 sm:py-3.5">
          {/* Tab 1: Public & Official Polls List (Compact uniform cards without poster thumbnails or edit clutter) */}
          {activeTab === 'public' && (
            <div className="space-y-2.5">
              {publicPolls.map((poll) => {
                const isSelected = selectedPoll?.id === poll.id;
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
                  voterDetailText = `${channelBadge} · ${channelVotes}/100명 (누적 ${totalVotes}명)`;
                  isFull = false;
                } else {
                  const maxCap = poll.maxVoters || 100;
                  const unlimited = isUnlimitedMaxVoters(poll.maxVoters);
                  isFull = !unlimited && totalVotes >= maxCap;
                  voterDetailText = unlimited ? '정원 제한 없음' : `정원 ${maxCap}명`;
                }

                const remainingTimeStr = formatRemainingTime(poll.expiresAt, isPermanent);

                return (
                  <div
                    key={poll.id}
                    onClick={() => {
                      if (selectedPollId !== poll.id) {
                        sounds.playClick();
                        setSelectedPollId(poll.id);
                      }
                    }}
                    className={`px-3.5 py-3 rounded-xl border text-left transition-colors flex flex-col gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800/80 border-sky-400/90 shadow-md'
                        : isTimeClosed
                        ? 'bg-slate-800/50 border-slate-700/80 hover:border-slate-600'
                        : 'bg-slate-800/45 border-slate-700/70 hover:border-slate-500/90'
                    }`}
                  >
                    {/* Top Row: Clean Unboxed Category & Status Metadata + Compact Right-Aligned Manage Button (0px card height growth) */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold min-w-0">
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

                        {normalizePollTheme(poll.theme, poll.id) === 'cinema' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-amber-300 font-extrabold whitespace-nowrap shrink-0">
                              🎬 시네마 특별관
                            </span>
                          </>
                        )}

                        {normalizePollTheme(poll.theme, poll.id) === 'winter' && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-sky-200 whitespace-nowrap shrink-0">
                              ⛄ 겨울분위기
                            </span>
                          </>
                        )}

                        {(normalizePollTheme(poll.theme, poll.id) === 'photo' ||
                          (isPhotoPollCandidates(poll.candidates) &&
                            normalizePollTheme(poll.theme, poll.id) !== 'cinema')) && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-amber-200 whitespace-nowrap shrink-0">
                              포토 투표소
                            </span>
                          </>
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

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-slate-400 font-semibold whitespace-nowrap shrink-0 tabular-nums">
                          후보 {poll.candidates.length}개
                        </span>

                        {isProtectedOfficialPoll(poll) ? (
                          isMasterAdmin && onOpenPollManage ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sounds.playClick();
                                onOpenPollManage(poll);
                              }}
                              title="공식 투표소 통합 수정 및 후보 사진 교체"
                              className="inline-flex items-center gap-0.5 h-5 py-0 px-1.5 leading-none rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition cursor-pointer"
                            >
                              <span>👑 공식 수정</span>
                            </button>
                          ) : null
                        ) : (
                          onOpenPollManage && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sounds.playClick();
                                onOpenPollManage(poll);
                              }}
                              title="개설자 관리 비밀번호 인증 후 투표소 및 후보 사진 수정"
                              className="inline-flex items-center gap-0.5 h-5 py-0 px-1.5 leading-none rounded bg-slate-700/85 hover:bg-slate-600 border border-slate-600 hover:border-amber-400/50 text-slate-200 hover:text-amber-200 text-[10.5px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer"
                            >
                              <span>⚙️ 관리</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Compact Title & 2-Line Clamped Description */}
                    <div className="w-full space-y-0.5">
                      <h3 className="text-sm sm:text-[15px] font-extrabold text-white whitespace-normal break-keep break-words leading-snug">
                        {poll.title}
                      </h3>
                      {poll.description && (
                        <p className="text-xs text-slate-400 whitespace-normal break-keep break-words leading-snug line-clamp-2">
                          {poll.description}
                        </p>
                      )}
                    </div>

                    {/* Closed Poll Final Winner Summary Box */}
                    {isTimeClosed && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/85 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                          <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="text-emerald-300 font-bold truncate">
                            최종 결과 · {winnerSummary.hasVotes ? winnerSummary.summaryText : '투표 없음 (0표)'}
                          </span>
                        </div>
                        {onOpenResultsDirect && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              sounds.playClick();
                              onOpenResultsDirect(poll, true);
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold whitespace-nowrap transition cursor-pointer shrink-0 self-end sm:self-auto"
                          >
                            <Trophy className="w-3 h-3 text-amber-300 shrink-0" />
                            <span>당선증·공고문</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Meta Stats + Compact Card Actions */}
                    <div className="pt-1.5 border-t border-slate-700/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] flex-wrap tabular-nums">
                        <span className="font-bold text-emerald-300 whitespace-nowrap shrink-0">
                          현재 접속 {liveCount}명
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-bold text-sky-200 whitespace-nowrap shrink-0">
                          {poll.isOfficial ? voterDetailText : `누적 투표 ${totalVotes}명`}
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
                        <button
                          type="button"
                          onClick={(e) => handleCopyLink(poll, e)}
                          title="이 투표소로 직행하는 초대 링크 복사"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-700/80 hover:bg-slate-600 border border-slate-600 text-slate-200 hover:text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="text-emerald-300">복사됨</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="w-3 h-3 text-sky-300 shrink-0" />
                              <span>초대 링크</span>
                            </>
                          )}
                        </button>

                        {onOpenResultsDirect && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              sounds.playClick();
                              onOpenResultsDirect(poll);
                            }}
                            title="개표결과 및 방명록 바로보기"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-700/80 hover:bg-slate-600 border border-slate-600 text-slate-200 hover:text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                          >
                            <BarChart3 className="w-3 h-3 text-emerald-300 shrink-0" />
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
                          onClick={(e) => {
                            e.stopPropagation();
                            sounds.playClick();
                            onSelectPollForEntry(poll);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-sm transition active:scale-95 cursor-pointer ${
                            isTimeClosed
                              ? 'bg-emerald-600 hover:bg-emerald-500'
                              : 'bg-sky-500 hover:bg-sky-400'
                          }`}
                        >
                          <span>{isTimeClosed ? '개표 참관' : '입장'}</span>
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
            <div className="bg-slate-800/45 border border-slate-700/70 rounded-xl p-4">
              <form onSubmit={handleJoinPrivate} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-slate-100">
                    모임 전용 비공개 투표소 코드 입장
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  개설자에게 전달받은 4자리 참여 입장 코드를 입력하면 해당 3D 투표소로 바로 이동합니다.
                </p>

                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={privateCode}
                    onChange={(e) => setPrivateCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="4자리 숫자 코드 입력"
                    className="flex-1 px-3.5 py-2 bg-slate-950 border border-slate-600 rounded-lg text-white font-mono text-sm tracking-widest focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={isSearchingCode}
                    className="px-4 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white font-bold text-xs rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isSearchingCode ? '조회 중...' : '코드로 입장 →'}
                  </button>
                </div>

                {privateCodeError && (
                  <p className="text-xs text-rose-400 font-semibold">{privateCodeError}</p>
                )}
              </form>

              {/* Known Private Polls List */}
              <div className="mt-3.5 pt-3 border-t border-slate-700/60">
                <span className="text-[11px] text-slate-400 font-bold">비공개 투표소 목록</span>
                <div className="mt-2 space-y-2">
                  {privatePolls.length === 0 ? (
                    <p className="text-xs text-slate-500 py-1.5">
                      이 브라우저에 등록되거나 조회된 비공개 투표소가 없습니다. 위 입력창에 4자리 코드를 입력해 주세요.
                    </p>
                  ) : (
                    privatePolls.map((p) => {
                      const isSelected = selectedPoll?.id === p.id;
                      const isOwner = isPollOwnerOrAdmin(p, authUserId);
                      const isUnlocked = unlockedPrivatePollIds.has(p.id) || isOwner;
                      const isCopied = copiedId === p.id;
                      const totalVotes = p.candidates.reduce(
                        (s, c) => s + (Number(c.votes) || 0),
                        0
                      );
                      const liveCount = livePresenceCounts[p.id] || 0;
                      const maxCap = p.maxVoters || 100;
                      const isUnlimitedCap = isUnlimitedMaxVoters(p.maxVoters);
                      const isTimeClosed = isPollExpired(p);
                      const remainingStr = formatRemainingTime(p.expiresAt, isPollPermanent(p));
                      const closedTimeStr = formatClosedDateTimeKorean(p.expiresAt);
                      const winnerSummary = getPollWinnerSummary(p.candidates);

                      return (
                        <div
                          key={p.id}
                          onClick={() => {
                            if (selectedPollId !== p.id) {
                              sounds.playClick();
                              setSelectedPollId(p.id);
                            }
                          }}
                          className={`px-3.5 py-2.5 rounded-xl border text-xs flex flex-col gap-1.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-slate-800/80 border-sky-400/90'
                              : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
                          }`}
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
                                  {normalizePollTheme(p.theme, p.id) === 'cinema' && (
                                    <span className="text-amber-300 mr-1.5">🎬 시네마 특별관 ·</span>
                                  )}
                                  {p.title}
                                </span>
                                {p.description && (
                                  <span className="text-[11px] text-slate-400 whitespace-normal break-keep break-words leading-snug line-clamp-1 block">
                                    {p.description}
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isProtectedOfficialPoll(p) && onOpenPollManage && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sounds.playClick();
                                  onOpenPollManage(p);
                                }}
                                title="개설자 관리 비밀번호 인증 후 투표소 및 후보 사진 수정"
                                className="inline-flex items-center gap-0.5 h-5 py-0 px-1.5 leading-none rounded bg-slate-700/85 hover:bg-slate-600 border border-slate-600 hover:border-amber-400/50 text-slate-200 hover:text-amber-200 text-[10.5px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer"
                              >
                                <span>⚙️ 관리</span>
                              </button>
                            )}
                          </div>

                          {isTimeClosed && isUnlocked && (
                            <div className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-emerald-500/30 text-[11px] text-emerald-300 font-bold flex items-center justify-between gap-2">
                              <span className="truncate">
                                최종 결과 · {winnerSummary.summaryText} (
                                {isUnlimitedCap
                                  ? `${totalVotes}명 참여`
                                  : `${totalVotes}/${maxCap}명 참여`}
                                )
                              </span>
                              {onOpenResultsDirect && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    sounds.playClick();
                                    onOpenResultsDirect(p, true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Trophy className="w-2.5 h-2.5 shrink-0" />
                                  <span>당선증·공고문</span>
                                </button>
                              )}
                            </div>
                          )}

                          <div className="pt-1.5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums">
                              <span className="text-emerald-300 font-bold whitespace-nowrap">
                                현재 접속 {liveCount}명
                              </span>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-sky-300 font-bold whitespace-nowrap">
                                누적 투표 {totalVotes}명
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
                                    <span>초대 링크</span>
                                  </>
                                )}
                              </button>

                              {onOpenResultsDirect && isUnlocked && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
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
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sounds.playClick();
                                  onSelectPollForEntry(p);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <span>입장</span>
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
        </div>

        {/* Bottom Fixed Entry Action & Beta Disclaimer (shrink-0 — Always visible on screen without scrolling) */}
        <div className="shrink-0 px-3.5 py-2.5 sm:px-6 sm:py-3 border-t border-slate-800 bg-slate-900/95 space-y-2">
          {selectedPoll && activeTab !== 'create' && (
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onSelectPollForEntry(selectedPoll);
              }}
              className={`w-full py-2.5 px-4 rounded-xl text-white text-xs sm:text-sm font-extrabold shadow-lg transition active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2 ${
                isSelectedPollClosed
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-sky-500 hover:bg-sky-400'
              }`}
            >
              <span className="truncate">
                {isSelectedPollClosed
                  ? `선택한 투표소 개표 참관 입장 · ${selectedPoll.title}`
                  : `선택한 투표소 입장하기 · ${selectedPoll.title}`}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[10.5px] sm:text-[11px] text-slate-400 font-medium text-center leading-snug">
            <span>{BETA_DISCLAIMER_TEXT}</span>
            <span className="inline-flex items-center gap-1 text-slate-400 whitespace-nowrap shrink-0">
              <span>· 보트버스 선거관리위원회</span>
              {onToggleMasterAdmin &&
                (isMasterAdmin ? (
                  <button
                    type="button"
                    onClick={onToggleMasterAdmin}
                    title="클릭하여 마스터 운영자 모드 즉시 잠금(OFF)"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 text-[10px] font-extrabold leading-none transition cursor-pointer whitespace-nowrap"
                  >
                    <span>👑 운영자 ON (잠금)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleMasterAdmin}
                    title="마스터 운영자 모드"
                    aria-label="마스터 운영자 모드"
                    className="inline-flex items-center justify-center px-1 py-0 text-[10.5px] leading-none text-slate-500 hover:text-slate-300 opacity-70 hover:opacity-100 transition cursor-pointer"
                  >
                    🔒
                  </button>
                ))}
            </span>
          </div>
        </div>
      </div>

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
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg transition cursor-pointer"
            >
              확인 및 내용 수정하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const PollLobbyModal = AvatarSelectModal;
