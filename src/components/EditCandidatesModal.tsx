import React, { useEffect, useMemo, useState } from 'react';
import {
  Candidate,
  PollStation,
  PollTheme,
  ResultVisibility,
  UNLIMITED_MAX_VOTERS,
  isUnlimitedMaxVoters,
  normalizePollTheme,
  normalizeResultVisibility,
} from '../types';
import { sounds } from '../sound';
import {
  checkPoliticalContent,
  isPollPermanent,
} from '../data/presetPolls';
import {
  FEATURED_TOLERANCE_CINEMA_TEMPLATE,
  generateSmartPartyAndSlogan,
} from '../utils/pollTemplates';
import {
  closePollNow,
  isProtectedOfficialPoll,
  reopenPollNow,
  resetPollVotesToZero,
  updatePollCandidates,
} from '../lib/voteverseBackend';
import {
  CandidatePosterInput,
  DURATION_OPTIONS,
} from './CreatePollModal';
import {
  compressImageFileToDataUrl,
  extractImageFileFromDataTransfer,
  getCinemaPresetPosterDataUrl,
} from '../utils/candidateImage';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Building2,
  CalendarClock,
  Camera,
  Check,
  Clock,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Film,
  Globe,
  Infinity as InfinityIcon,
  KeyRound,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  TimerOff,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';

export interface SavedPollEditResult {
  candidates: Candidate[];
  title: string;
  description: string;
  theme: PollTheme;
  category: PollStation['category'];
  accessCode?: string;
  adminPin?: string;
  maxVoters: number;
  isPermanent: boolean;
  expiresAt?: number;
  durationHours: number;
  resultVisibility: ResultVisibility;
}

export interface EditCandidatesModalProps {
  poll: PollStation;
  verifiedPin?: string;
  isMasterAdmin?: boolean;
  isPollClosed?: boolean;
  onClosePollNow?: () => Promise<void> | void;
  onPollScheduleChanged?: (schedule: {
    isPermanent: boolean;
    expiresAt?: number;
    durationHours?: number;
  }) => void;
  onDeletePoll?: () => Promise<void> | void;
  onVotesReset?: (zeroedCandidates: Candidate[]) => void;
  onSaved: (result: SavedPollEditResult) => void;
  onClose: () => void;
}

interface EditableCandidate extends Candidate {
  photoDeleted?: boolean;
}

type ScheduleEditMode = 'keep' | 'permanent' | 'preset' | 'custom_datetime';

const CANDIDATE_COLOR_CHIPS: ReadonlyArray<{
  badge: string;
  hex: string;
  label: string;
}> = [
  { badge: 'rose', hex: '#f43f5e', label: '로즈' },
  { badge: 'blue', hex: '#3b82f6', label: '블루' },
  { badge: 'emerald', hex: '#10b981', label: '에메랄드' },
  { badge: 'amber', hex: '#f59e0b', label: '앰버' },
  { badge: 'purple', hex: '#8b5cf6', label: '퍼플' },
  { badge: 'indigo', hex: '#6366f1', label: '인디고' },
  { badge: 'teal', hex: '#14b8a6', label: '틸' },
  { badge: 'orange', hex: '#f97316', label: '오렌지' },
  { badge: 'cyan', hex: '#06b6d4', label: '시안' },
  { badge: 'pink', hex: '#ec4899', label: '핑크' },
];

const QUICK_MAX_VOTER_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '10명', value: 10 },
  { label: '20명', value: 20 },
  { label: '30명', value: 30 },
  { label: '50명', value: 50 },
  { label: '100명', value: 100 },
  { label: '300명', value: 300 },
  { label: '제한 없음', value: UNLIMITED_MAX_VOTERS },
];

function formatKoreanDateTime(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}년 ${m}월 ${day}일 ${hh}:${mm}`;
}

function toDatetimeLocalValue(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

function formatDurationRelativeNote(hours: number): string {
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `저장 시점 기준 약 ${mins}분 후 자동 마감`;
  }
  if (hours <= 24) {
    return `저장 시점 기준 약 ${Math.round(hours)}시간 후 자동 마감`;
  }
  const days = Math.round(hours / 24);
  return `저장 시점 기준 약 ${days}일(${Math.round(hours)}시간) 후 자동 마감`;
}

export const EditCandidatesModal: React.FC<EditCandidatesModalProps> = ({
  poll,
  verifiedPin,
  isMasterAdmin = false,
  isPollClosed = false,
  onClosePollNow,
  onPollScheduleChanged,
  onDeletePoll,
  onVotesReset,
  onSaved,
  onClose,
}) => {
  const isOfficialPoll = isProtectedOfficialPoll(poll);

  // Live clock for accurate deadline preview & closed state
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Baseline schedule state (updated live if operator clicks [즉시 마감] or [마감 해제])
  const [baselineIsPermanent, setBaselineIsPermanent] = useState<boolean>(() =>
    isPollPermanent(poll)
  );
  const [baselineExpiresAt, setBaselineExpiresAt] = useState<number | undefined>(() =>
    isPollPermanent(poll) ? undefined : poll.expiresAt
  );

  // Keep baseline synced if parent updates poll.expiresAt externally while mode is 'keep'
  useEffect(() => {
    const perm = isPollPermanent(poll);
    setBaselineIsPermanent(perm);
    setBaselineExpiresAt(perm ? undefined : poll.expiresAt);
  }, [poll.id, poll.isPermanent, poll.expiresAt]);

  const effectiveCurrentlyClosed = useMemo(() => {
    if (baselineIsPermanent) return false;
    if (typeof baselineExpiresAt === 'number') {
      return baselineExpiresAt <= nowTs;
    }
    return Boolean(isPollClosed);
  }, [baselineIsPermanent, baselineExpiresAt, nowTs, isPollClosed]);

  // ① 투표 마감 시간 설정 state — DEFAULT IS ALWAYS 'keep' ('현재 마감 시간 유지')
  const [scheduleMode, setScheduleMode] = useState<ScheduleEditMode>('keep');
  const [draftDurationHours, setDraftDurationHours] = useState<number>(() =>
    poll.durationHours && poll.durationHours > 0 ? poll.durationHours : 24
  );
  const [customDatetimeStr, setCustomDatetimeStr] = useState<string>(() => {
    const seedTs =
      poll.expiresAt && poll.expiresAt > Date.now() + 60 * 1000
        ? poll.expiresAt
        : Date.now() + 24 * 3600 * 1000;
    return toDatetimeLocalValue(seedTs);
  });

  // ② 최대 참여 정원(max_voters) state
  const [isUnlimitedVoters, setIsUnlimitedVoters] = useState<boolean>(() =>
    isUnlimitedMaxVoters(poll.maxVoters)
  );
  const [maxVotersInput, setMaxVotersInput] = useState<string>(() => {
    if (isUnlimitedMaxVoters(poll.maxVoters)) return '100';
    return String(Math.max(1, Number(poll.maxVoters) || 100));
  });

  // ③ 개표 결과 공개 시점 & 공개 범위 & 관리 PIN state
  const [draftResultVisibility, setDraftResultVisibility] = useState<ResultVisibility>(() =>
    normalizeResultVisibility(poll.resultVisibility)
  );
  const [draftIsPrivate, setDraftIsPrivate] = useState<boolean>(
    () => poll.category === 'private'
  );
  const [draftAccessCode, setDraftAccessCode] = useState<string>(
    () => (poll.accessCode || '').trim()
  );
  const [draftAdminPin, setDraftAdminPin] = useState<string>(() => {
    if (poll.adminPin && /^\d{4}$/.test(poll.adminPin.trim())) {
      return poll.adminPin.trim();
    }
    if (!isOfficialPoll && verifiedPin && /^\d{4}$/.test(verifiedPin.trim())) {
      return verifiedPin.trim();
    }
    return '';
  });
  const [showAdminPinText, setShowAdminPinText] = useState<boolean>(false);

  // ④ 기본 정보 & 공간 테마 & 후보(포스터/사진/컬러칩) state
  const [draftTitle, setDraftTitle] = useState<string>(() => poll.title || '');
  const [draftDescription, setDraftDescription] = useState<string>(() => poll.description || '');
  const [draftTheme, setDraftTheme] = useState<PollTheme>(() =>
    normalizePollTheme(poll.theme, poll.id)
  );

  const isCinema = draftTheme === 'cinema';

  const [draftCandidates, setDraftCandidates] = useState<EditableCandidate[]>(() =>
    poll.candidates.map((c, idx) => {
      const fallbackChip = CANDIDATE_COLOR_CHIPS[idx % CANDIDATE_COLOR_CHIPS.length];
      return {
        ...c,
        symbolNumber: c.symbolNumber || idx + 1,
        party: c.party || (isCinema ? `상영 후보 ${idx + 1}번` : `기호 ${idx + 1}번`),
        subtitle: c.subtitle ?? c.description ?? '',
        description: c.subtitle ?? c.description ?? '',
        badgeColor: c.badgeColor || fallbackChip.badge,
        accentBg: c.accentBg || fallbackChip.hex,
        votes: Number(c.votes) || 0,
        photoDeleted: false,
      };
    })
  );
  const [rowVariations, setRowVariations] = useState<Record<number, number>>({});

  // Status & confirmation states
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmCloseNow, setConfirmCloseNow] = useState<boolean>(false);
  const [confirmDeletePoll, setConfirmDeletePoll] = useState<boolean>(false);
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);

  // ⑤ 2-step 0-vote reset confirmation state
  const [isResetVotesPanelOpen, setIsResetVotesPanelOpen] = useState<boolean>(false);
  const [resetVotesChecked, setResetVotesChecked] = useState<boolean>(false);
  const [isResettingVotes, setIsResettingVotes] = useState<boolean>(false);

  const totalCurrentVotes = useMemo(
    () => draftCandidates.reduce((acc, c) => acc + (Number(c.votes) || 0), 0),
    [draftCandidates]
  );

  const politicalCheck = useMemo(() => {
    const texts: string[] = [draftTitle, draftDescription];
    for (const c of draftCandidates) {
      texts.push(c.title, c.party, c.subtitle || '');
    }
    return checkPoliticalContent(texts);
  }, [draftTitle, draftDescription, draftCandidates]);

  const parsedCustomDatetimeTs = useMemo(() => {
    if (!customDatetimeStr) return NaN;
    const ts = new Date(customDatetimeStr).getTime();
    return Number.isFinite(ts) ? ts : NaN;
  }, [customDatetimeStr]);

  const isHourlyInt =
    draftDurationHours >= 1 &&
    draftDurationHours <= 24 &&
    Math.abs(draftDurationHours - Math.round(draftDurationHours)) < 0.001;
  const sliderHourVal = isHourlyInt
    ? Math.round(draftDurationHours)
    : draftDurationHours < 1
    ? 1
    : 24;

  // Current saved deadline summary text
  const currentDeadlineSummaryText = useMemo(() => {
    if (baselineIsPermanent) {
      return '상시 운영 (무기한)';
    }
    if (typeof baselineExpiresAt === 'number' && Number.isFinite(baselineExpiresAt)) {
      const formatted = formatKoreanDateTime(baselineExpiresAt);
      return baselineExpiresAt <= nowTs
        ? `마감됨 (${formatted} 마감 완료)`
        : `${formatted} 마감`;
    }
    return effectiveCurrentlyClosed ? '마감됨' : '상시 운영 (무기한)';
  }, [baselineIsPermanent, baselineExpiresAt, nowTs, effectiveCurrentlyClosed]);

  // Execute Immediate Close right inside Section ①
  const handleExecuteImmediateClose = async () => {
    if (isProcessingAction || isSaving || isResettingVotes) return;
    sounds.playClick();
    setIsProcessingAction(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      const res = await closePollNow(poll.id, poll, {
        adminPin: verifiedPin?.trim() || draftAdminPin.trim() || undefined,
        isMasterAdmin,
      });

      if (!res.success) {
        sounds.playWarning();
        setErrorMsg(res.error || '투표 즉시 마감 처리에 실패했습니다.');
        return;
      }

      setBaselineIsPermanent(false);
      setBaselineExpiresAt(res.expiresAt);
      setScheduleMode('keep');
      setConfirmCloseNow(false);
      setStatusNotice('투표가 즉시 마감되어 최종 개표 결과가 확정되었습니다.');
      sounds.playChime();
      onPollScheduleChanged?.({
        isPermanent: false,
        expiresAt: res.expiresAt,
      });
      // Notify optional legacy callback if parent relies on it for toast/UI refresh
      if (onClosePollNow && !onPollScheduleChanged) {
        await onClosePollNow();
      }
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Execute Immediate Reopen right inside Section ①
  const handleExecuteReopenNow = async () => {
    if (isProcessingAction || isSaving || isResettingVotes) return;
    sounds.playClick();
    setIsProcessingAction(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      const makePermanent = scheduleMode === 'permanent';
      let targetExpiresAt: number | undefined;
      let durationHoursToApply = 24;

      if (scheduleMode === 'custom_datetime') {
        if (!Number.isFinite(parsedCustomDatetimeTs) || parsedCustomDatetimeTs <= Date.now()) {
          sounds.playWarning();
          setErrorMsg('마감 해제할 날짜·시각을 현재 시각 이후로 선택해 주세요.');
          setIsProcessingAction(false);
          return;
        }
        targetExpiresAt = parsedCustomDatetimeTs;
        durationHoursToApply = Math.max(
          1 / 60,
          (parsedCustomDatetimeTs - Date.now()) / (3600 * 1000)
        );
      } else if (scheduleMode === 'preset') {
        durationHoursToApply = draftDurationHours > 0 ? draftDurationHours : 24;
      } else {
        durationHoursToApply =
          poll.durationHours && poll.durationHours > 0 ? poll.durationHours : 24;
      }

      const res = await reopenPollNow(poll.id, poll, {
        adminPin: verifiedPin?.trim() || draftAdminPin.trim() || undefined,
        isMasterAdmin,
        makePermanent,
        durationHours: durationHoursToApply,
        targetExpiresAt,
      });

      if (!res.success) {
        sounds.playWarning();
        setErrorMsg(res.error || '투표 마감 해제에 실패했습니다.');
        return;
      }

      setBaselineIsPermanent(res.isPermanent);
      setBaselineExpiresAt(res.expiresAt);
      setDraftDurationHours(res.durationHours);
      if (res.expiresAt) {
        setCustomDatetimeStr(toDatetimeLocalValue(res.expiresAt));
      }
      setScheduleMode('keep');
      setStatusNotice(
        res.isPermanent
          ? '마감이 해제되어 상시 운영(무기한) 투표 진행 중 상태로 재오픈되었습니다.'
          : `마감이 해제되어 ${formatKoreanDateTime(res.expiresAt!)}까지 투표 진행 중으로 재오픈되었습니다.`
      );
      sounds.playChime();
      onPollScheduleChanged?.({
        isPermanent: res.isPermanent,
        expiresAt: res.expiresAt,
        durationHours: res.durationHours,
      });
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleApplyCinema4Preset = () => {
    sounds.playClick();
    setErrorMsg(null);
    const presetPosters = [
      getCinemaPresetPosterDataUrl('possible_love'),
      getCinemaPresetPosterDataUrl('decision_to_leave'),
      getCinemaPresetPosterDataUrl('groundhog_day'),
      getCinemaPresetPosterDataUrl('silver_linings'),
    ];

    setDraftCandidates((prev) =>
      FEATURED_TOLERANCE_CINEMA_TEMPLATE.choices.map((choice, idx) => {
        const existing = prev[idx];
        const chip = CANDIDATE_COLOR_CHIPS[idx % CANDIDATE_COLOR_CHIPS.length];
        return {
          id: existing?.id || `${poll.id}-c${idx + 1}`,
          symbolNumber: idx + 1,
          title: choice.title,
          party: choice.party,
          subtitle: choice.subtitle,
          description: choice.subtitle,
          badgeColor: choice.badgeColor || chip.badge,
          accentBg: choice.accentBg || chip.hex,
          votes: existing ? Number(existing.votes) || 0 : 0,
          imageUrl: existing?.imageUrl || presetPosters[idx] || undefined,
          photoDeleted: false,
        };
      })
    );
  };

  const handleAutoRecommendRow = (index: number) => {
    sounds.playClick();
    const nextVar = (rowVariations[index] || 0) + 1;
    setRowVariations((prev) => ({ ...prev, [index]: nextVar }));

    setDraftCandidates((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const { party, slogan } = generateSmartPartyAndSlogan(
          item.title,
          null,
          idx,
          nextVar,
          draftTheme
        );
        return {
          ...item,
          party,
          subtitle: item.subtitle?.trim() ? item.subtitle : slogan,
          description: item.subtitle?.trim() ? item.subtitle : slogan,
        };
      })
    );
  };

  const handleAutoRecommendAll = () => {
    sounds.playClick();
    const nextVars: Record<number, number> = {};
    setDraftCandidates((prev) =>
      prev.map((item, idx) => {
        const v = (rowVariations[idx] || 0) + 1;
        nextVars[idx] = v;
        const { party, slogan } = generateSmartPartyAndSlogan(
          item.title,
          null,
          idx,
          v,
          draftTheme
        );
        return {
          ...item,
          party,
          subtitle: slogan,
          description: slogan,
        };
      })
    );
    setRowVariations(nextVars);
  };

  const handleSelectCandidateColor = (index: number, badge: string, hex: string) => {
    sounds.playClick();
    setDraftCandidates((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              badgeColor: badge,
              accentBg: hex,
            }
          : item
      )
    );
  };

  const handleAddCandidate = () => {
    if (draftCandidates.length >= 10) return;
    sounds.playClick();
    setErrorMsg(null);
    const nextIdx = draftCandidates.length;
    const chip = CANDIDATE_COLOR_CHIPS[nextIdx % CANDIDATE_COLOR_CHIPS.length];
    setDraftCandidates((prev) => [
      ...prev,
      {
        id: `${poll.id}-c${nextIdx + 1}-${Date.now().toString(36)}`,
        symbolNumber: nextIdx + 1,
        title: '',
        party: isCinema ? '감독 · 장르' : `기호 ${nextIdx + 1}번`,
        subtitle: '',
        description: '',
        badgeColor: chip.badge,
        accentBg: chip.hex,
        votes: 0,
        photoDeleted: false,
      },
    ]);
  };

  const handleMoveCandidate = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= draftCandidates.length) return;
    sounds.playClick();
    setErrorMsg(null);
    setDraftCandidates((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = temp;
      return next.map((item, idx) => ({
        ...item,
        symbolNumber: idx + 1,
      }));
    });
  };

  const handleRemoveCandidate = (index: number) => {
    if (draftCandidates.length <= 2) return;
    sounds.playClick();
    setErrorMsg(null);
    setDraftCandidates((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({
          ...item,
          symbolNumber: idx + 1,
        }))
    );
  };

  const handlePosterChange = (index: number, dataUrl: string | undefined) => {
    setErrorMsg(null);
    setStatusNotice(null);
    setDraftCandidates((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              imageUrl: dataUrl,
              imageCrop: undefined,
              photoDeleted: !dataUrl,
            }
          : item
      )
    );
  };

  const handleExecuteResetVotesToZero = async () => {
    if (!resetVotesChecked || isResettingVotes || isSaving || isProcessingAction) return;
    sounds.playClick();
    setIsResettingVotes(true);
    setErrorMsg(null);
    setStatusNotice(null);

    try {
      const res = await resetPollVotesToZero(
        poll.id,
        {
          ...poll,
          title: draftTitle.trim() || poll.title,
          description: draftDescription.trim(),
          theme: draftTheme,
          candidates: draftCandidates,
        },
        {
          adminPin: verifiedPin?.trim() || draftAdminPin.trim() || undefined,
          isMasterAdmin,
        }
      );

      if (!res.success) {
        sounds.playWarning();
        setErrorMsg(res.error || '투표 기록 및 득표수 초기화에 실패했습니다.');
        return;
      }

      setDraftCandidates((prev) =>
        prev.map((c, idx) => ({
          ...c,
          symbolNumber: idx + 1,
          votes: 0,
        }))
      );
      setIsResetVotesPanelOpen(false);
      setResetVotesChecked(false);
      setStatusNotice('모든 투표 기록과 후보 득표수가 0표로 초기화되어 DB에 즉시 반영되었습니다.');
      sounds.playChime();
      onVotesReset?.(res.candidates);
    } finally {
      setIsResettingVotes(false);
    }
  };

  const handleConfirmDeletePoll = async () => {
    if (isProcessingAction || !onDeletePoll) return;
    setIsProcessingAction(true);
    try {
      await onDeletePoll();
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isProcessingAction || isResettingVotes) return;

    const cleanPollTitle = draftTitle.trim();
    if (!cleanPollTitle) {
      sounds.playWarning();
      setErrorMsg('투표소 제목을 입력해 주세요.');
      return;
    }

    const emptyCandidate = draftCandidates.find((c) => !c.title.trim());
    if (emptyCandidate) {
      sounds.playWarning();
      setErrorMsg(
        isCinema
          ? '모든 상영 후보작의 영화 제목을 입력해 주세요.'
          : '모든 후보의 이름을 입력해 주세요.'
      );
      return;
    }

    // Validate maxVoters
    let resolvedMaxVoters = UNLIMITED_MAX_VOTERS;
    if (!isUnlimitedVoters) {
      const parsedMax = Number(maxVotersInput.trim());
      if (!Number.isFinite(parsedMax) || parsedMax < 1) {
        sounds.playWarning();
        setErrorMsg('최대 참여 정원(투표 인원수)을 1명 이상의 숫자로 입력하거나 [제한 없음]을 선택해 주세요.');
        return;
      }
      resolvedMaxVoters = Math.min(UNLIMITED_MAX_VOTERS - 1, Math.round(parsedMax));
    }

    // Validate private access code
    const cleanAccessCode = draftAccessCode.trim();
    if (draftIsPrivate && !/^\d{4}$/.test(cleanAccessCode)) {
      sounds.playWarning();
      setErrorMsg('비공개 투표소로 운영하려면 참여자용 4자리 숫자 입장코드를 입력해 주세요.');
      return;
    }

    // Validate creator admin PIN (if non-official & provided/changed)
    const cleanNextAdminPin = draftAdminPin.trim();
    if (!isOfficialPoll && cleanNextAdminPin && !/^\d{4}$/.test(cleanNextAdminPin)) {
      sounds.playWarning();
      setErrorMsg('개설자 관리 비밀번호는 숫자 4자리로 입력해 주세요.');
      return;
    }

    // Resolve deadline / permanent schedule according to selected tab
    let resolvedIsPermanent = baselineIsPermanent;
    let resolvedExpiresAt: number | null = baselineIsPermanent
      ? null
      : baselineExpiresAt ?? null;
    let resolvedDurationHours =
      poll.durationHours && poll.durationHours > 0 ? poll.durationHours : 24;

    if (scheduleMode === 'keep') {
      resolvedIsPermanent = baselineIsPermanent;
      resolvedExpiresAt = baselineIsPermanent ? null : baselineExpiresAt ?? null;
      resolvedDurationHours =
        poll.durationHours && poll.durationHours > 0 ? poll.durationHours : 24;
    } else if (scheduleMode === 'permanent') {
      resolvedIsPermanent = true;
      resolvedExpiresAt = null;
      resolvedDurationHours = 720;
    } else if (scheduleMode === 'preset') {
      resolvedIsPermanent = false;
      resolvedDurationHours = draftDurationHours > 0 ? draftDurationHours : 24;
      resolvedExpiresAt = Date.now() + resolvedDurationHours * 3600 * 1000;
    } else if (scheduleMode === 'custom_datetime') {
      if (!Number.isFinite(parsedCustomDatetimeTs)) {
        sounds.playWarning();
        setErrorMsg('직접 지정할 마감 날짜와 시각을 정확히 선택해 주세요.');
        return;
      }
      if (parsedCustomDatetimeTs <= Date.now()) {
        sounds.playWarning();
        setErrorMsg(
          '직접 지정 마감 일시는 현재 시각 이후로 설정해 주세요. (즉시 마감하려면 [⏱️ 즉시 투표 마감] 버튼을 이용해 주세요)'
        );
        return;
      }
      resolvedIsPermanent = false;
      resolvedExpiresAt = parsedCustomDatetimeTs;
      resolvedDurationHours = Math.max(
        1 / 60,
        (parsedCustomDatetimeTs - Date.now()) / (3600 * 1000)
      );
    }

    if (politicalCheck.hasForbidden) {
      sounds.playWarning();
      setErrorMsg(
        `정치인 성명 또는 선거 관련 키워드('${politicalCheck.keyword}')는 사용할 수 없습니다.`
      );
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setStatusNotice(null);

    const deletedPhotoIds = draftCandidates
      .filter((c) => c.photoDeleted && !c.imageUrl)
      .map((c) => c.id);

    const cleanPollDesc = draftDescription.trim();

    const res = await updatePollCandidates(poll.id, draftCandidates, {
      adminPin: verifiedPin?.trim() || poll.adminPin?.trim() || cleanNextAdminPin || undefined,
      basePoll: poll,
      isMasterAdmin,
      deletedPhotoIds,
      pollMeta: {
        title: cleanPollTitle,
        description: cleanPollDesc,
        theme: draftTheme,
        category: draftIsPrivate ? 'private' : 'public',
        accessCode: draftIsPrivate ? cleanAccessCode : undefined,
        adminPin: !isOfficialPoll ? cleanNextAdminPin || poll.adminPin : undefined,
        maxVoters: resolvedMaxVoters,
        isPermanent: resolvedIsPermanent,
        expiresAt: resolvedExpiresAt,
        durationHours: resolvedDurationHours,
        resultVisibility: draftResultVisibility,
      },
    });

    setIsSaving(false);

    if (!res.success) {
      sounds.playWarning();
      setErrorMsg(res.error || '투표소 설정 및 후보 저장에 실패했습니다.');
      return;
    }

    const meta = res.pollMeta;
    sounds.playChime();
    onSaved({
      candidates: res.candidates,
      title: meta?.title ?? cleanPollTitle,
      description: meta?.description ?? cleanPollDesc,
      theme: meta?.theme ?? draftTheme,
      category: meta?.category ?? (draftIsPrivate ? 'private' : 'public'),
      accessCode: meta?.accessCode ?? (draftIsPrivate ? cleanAccessCode : undefined),
      adminPin: meta?.adminPin ?? (!isOfficialPoll ? cleanNextAdminPin || poll.adminPin : undefined),
      maxVoters: meta?.maxVoters ?? resolvedMaxVoters,
      isPermanent: meta?.isPermanent ?? resolvedIsPermanent,
      expiresAt: meta?.isPermanent
        ? undefined
        : meta?.expiresAt ?? (resolvedExpiresAt || undefined),
      durationHours: meta?.durationHours ?? resolvedDurationHours,
      resultVisibility: meta?.resultVisibility ?? draftResultVisibility,
    });
  };

  const shortDurationOpts = DURATION_OPTIONS.filter((o) => o.group === 'short');
  const hourlyDurationOpts = DURATION_OPTIONS.filter((o) => o.group === 'hourly');
  const dailyDurationOpts = DURATION_OPTIONS.filter((o) => o.group === 'daily');

  const parsedNumericMax = Number(maxVotersInput.trim());

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-5 bg-slate-950/88 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden text-slate-100 ${
          isOfficialPoll
            ? 'bg-slate-900 border-amber-400/55'
            : isCinema
            ? 'bg-slate-900 border-amber-400/45'
            : 'bg-slate-900 border-slate-700/90'
        }`}
      >
        {/* Top Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                isOfficialPoll || isCinema
                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                  : 'bg-sky-500/15 border-sky-400/45 text-sky-300'
              }`}
            >
              {isOfficialPoll ? (
                <Crown className="w-4 h-4" />
              ) : isCinema ? (
                <Film className="w-4 h-4" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                {isOfficialPoll
                  ? '공식 투표소 통합 운영 · 설정 및 후보 관리 (마스터 운영자)'
                  : '투표소 운영자 통합 설정 · 마감 · 정원 · 후보 관리'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">{poll.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              onClose();
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-4">
            {/* Zero Vote-Loss Guarantee Banner */}
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-bold text-emerald-200">
                  {isOfficialPoll ? '마스터 운영자 인증 완료' : '운영자 인증 완료'} · 마감 시간·참여 정원·개표 시점·후보 사진을 변경해도 기존 득표수({totalCurrentVotes}표)는 100% 보존됩니다.
                </p>
                <p className="text-[11px] text-emerald-300/85">
                  [+ 새 투표소] 개설 시 설정 가능한 모든 옵션을 이곳에서 언제든 수정하고 즉시 실시간 반영할 수 있습니다.
                </p>
              </div>
            </div>

            {statusNotice && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-950/80 border border-sky-400/50 text-sky-200 text-xs font-bold">
                <Check className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{statusNotice}</span>
              </div>
            )}

            {/* ================================================================= */}
            {/* ① 투표 마감 시간 설정 (유지 · 상시 운영 · 빠른 연장 · 날짜 직접 지정 · 즉시 마감 / 재오픈) */}
            {/* ================================================================= */}
            <section className="p-3.5 rounded-xl bg-slate-800/55 border border-slate-700/80 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  <h4 className="text-xs sm:text-[13px] font-extrabold text-white">
                    ① 투표 마감 시간 설정
                  </h4>
                </div>
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    effectiveCurrentlyClosed
                      ? 'text-rose-300'
                      : baselineIsPermanent
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }`}
                >
                  현재 설정: {currentDeadlineSummaryText}
                </span>
              </div>

              {/* Primary Mode Tabs: Default is ALWAYS 'keep' ('현재 마감 시간 유지') */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setScheduleMode('keep');
                  }}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    scheduleMode === 'keep'
                      ? 'bg-sky-500/25 border-sky-400 text-sky-100 shadow-sm'
                      : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>현재 마감 시간 유지</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setScheduleMode('permanent');
                  }}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    scheduleMode === 'permanent'
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 shadow-sm'
                      : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>상시 운영(무기한)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setScheduleMode('custom_datetime');
                  }}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    scheduleMode === 'custom_datetime'
                      ? 'bg-amber-500/25 border-amber-400 text-amber-100 shadow-sm'
                      : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                  <span>날짜 · 시각 직접 지정</span>
                </button>
              </div>

              {/* Quick Duration Buttons (1분 ~ 7일) */}
              <div className="bg-slate-900/65 border border-slate-700/70 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10.5px] font-bold text-slate-300">
                    빠른 마감 시간 재설정 · 연장 (클릭 시 저장 시점 기준으로 적용)
                  </span>
                  {scheduleMode !== 'keep' && (
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        setScheduleMode('keep');
                      }}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-semibold text-slate-300 cursor-pointer transition whitespace-nowrap"
                    >
                      현재 마감 시간 유지로 되돌리기
                    </button>
                  )}
                </div>

                {/* 초단기 + 다일 한 줄, 당일 시간 단위 한 줄 */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-5 gap-1.5">
                    {shortDurationOpts.map((opt) => {
                      const active =
                        scheduleMode === 'preset' &&
                        Math.abs(draftDurationHours - opt.hours) < 0.001;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            sounds.playClick();
                            setScheduleMode('preset');
                            setDraftDurationHours(opt.hours);
                          }}
                          className={`py-1.5 px-1.5 rounded-md text-center text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                            active
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {dailyDurationOpts.map((opt) => {
                      const active =
                        scheduleMode === 'preset' &&
                        Math.abs(draftDurationHours - opt.hours) < 0.001;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            sounds.playClick();
                            setScheduleMode('preset');
                            setDraftDurationHours(opt.hours);
                          }}
                          className={`py-1.5 px-1.5 rounded-md text-center text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                            active
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {hourlyDurationOpts.map((opt) => {
                      const active =
                        scheduleMode === 'preset' &&
                        Math.abs(draftDurationHours - opt.hours) < 0.001;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            sounds.playClick();
                            setScheduleMode('preset');
                            setDraftDurationHours(opt.hours);
                          }}
                          className={`py-1.5 px-1 rounded-md text-center text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                            active
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 1~24시간 1시간 단위 직접 선택 드롭다운 + 슬라이더 */}
                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold text-sky-300">
                      1~24시간 1시간 단위 직접 선택
                    </span>
                    <select
                      aria-label="1~24시간 1시간 단위 직접 선택"
                      value={
                        scheduleMode === 'preset' && isHourlyInt
                          ? String(Math.round(draftDurationHours))
                          : ''
                      }
                      onChange={(e) => {
                        const hrs = Number(e.target.value);
                        if (Number.isFinite(hrs) && hrs >= 1 && hrs <= 24) {
                          sounds.playClick();
                          setScheduleMode('preset');
                          setDraftDurationHours(hrs);
                        }
                      }}
                      className="px-2 py-1 bg-slate-950 border border-slate-600 rounded-md text-[11px] font-bold text-amber-300 focus:outline-none focus:border-amber-400 cursor-pointer"
                    >
                      <option value="" disabled>
                        1~24시간 직접 선택
                      </option>
                      {Array.from({ length: 24 }, (_, idx) => idx + 1).map((h) => (
                        <option key={h} value={String(h)}>
                          {h}시간 후 마감
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                      1시간
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={24}
                      step={1}
                      value={sliderHourVal}
                      onChange={(e) => {
                        setScheduleMode('preset');
                        setDraftDurationHours(Number(e.target.value));
                      }}
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                      24시간
                    </span>
                  </div>
                </div>

                {/* datetime-local Calendar/Clock Direct Picker */}
                <div className="pt-2 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label
                    htmlFor="poll-custom-datetime-input"
                    className="text-[10.5px] font-bold text-amber-200 flex items-center gap-1.5"
                  >
                    <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>달력 · 시계로 정확한 마감 일시 지정</span>
                  </label>
                  <input
                    id="poll-custom-datetime-input"
                    type="datetime-local"
                    value={customDatetimeStr}
                    min={toDatetimeLocalValue(nowTs + 60 * 1000)}
                    onChange={(e) => {
                      setCustomDatetimeStr(e.target.value);
                      setScheduleMode('custom_datetime');
                    }}
                    onFocus={() => {
                      if (scheduleMode !== 'custom_datetime') {
                        setScheduleMode('custom_datetime');
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-lg bg-slate-950 border text-xs font-bold tabular-nums focus:outline-none cursor-pointer ${
                      scheduleMode === 'custom_datetime'
                        ? 'border-amber-400 text-amber-200 ring-1 ring-amber-400/35'
                        : 'border-slate-700 text-slate-200 hover:border-slate-500'
                    }`}
                  />
                </div>
              </div>

              {/* Live Scheduled Deadline Preview Box */}
              <div className="px-3 py-2 rounded-lg bg-slate-950/90 border border-amber-500/35 text-[11px] leading-snug">
                {scheduleMode === 'keep' ? (
                  <div className="text-slate-200 font-semibold">
                    저장 시 적용될 마감 설정:{' '}
                    <span className="text-sky-300 font-extrabold">
                      현재 마감 시간 그대로 유지 ({currentDeadlineSummaryText})
                    </span>
                  </div>
                ) : scheduleMode === 'permanent' ? (
                  <div className="text-slate-200 font-semibold">
                    저장 시 적용될 마감 설정:{' '}
                    <span className="text-emerald-300 font-extrabold">
                      상시 운영 (무기한 · 자동 마감 없음)
                    </span>
                    {effectiveCurrentlyClosed && (
                      <span className="text-amber-300 font-bold ml-1.5">
                        · 마감 상태가 즉시 해제되어 다시 투표할 수 있습니다
                      </span>
                    )}
                  </div>
                ) : scheduleMode === 'preset' ? (
                  <div className="text-slate-200 font-semibold">
                    마감 예정 일시 미리보기:{' '}
                    <span className="text-amber-300 font-extrabold tabular-nums">
                      {formatKoreanDateTime(nowTs + draftDurationHours * 3600 * 1000)}
                    </span>{' '}
                    <span className="text-sky-300 font-bold">
                      ({formatDurationRelativeNote(draftDurationHours)})
                    </span>
                  </div>
                ) : (
                  <div className="text-slate-200 font-semibold">
                    직접 지정 마감 예정 일시:{' '}
                    {Number.isFinite(parsedCustomDatetimeTs) ? (
                      <>
                        <span
                          className={`font-extrabold tabular-nums ${
                            parsedCustomDatetimeTs > nowTs ? 'text-amber-300' : 'text-rose-400'
                          }`}
                        >
                          {formatKoreanDateTime(parsedCustomDatetimeTs)}
                        </span>{' '}
                        <span className="text-[10.5px] text-slate-400">
                          {parsedCustomDatetimeTs > nowTs
                            ? '(저장 시 해당 일시에 자동 마감됩니다)'
                            : '(현재 시각 이후의 날짜·시간을 선택해 주세요)'}
                        </span>
                      </>
                    ) : (
                      <span className="text-rose-300 font-bold">날짜와 시각을 선택해 주세요</span>
                    )}
                  </div>
                )}
              </div>

              {/* Immediate Close (when active) OR Immediate Reopen (when already closed) */}
              <div className="pt-1 flex flex-col gap-2">
                {!effectiveCurrentlyClosed ? (
                  <>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10.5px] text-slate-400">
                        예정된 마감 시각 전이라도 지금 바로 투표를 종료하고 개표를 확정할 수 있습니다.
                      </span>
                      <button
                        type="button"
                        disabled={isProcessingAction || isSaving}
                        onClick={() => {
                          sounds.playClick();
                          setConfirmCloseNow((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                      >
                        <TimerOff className="w-3.5 h-3.5 shrink-0" />
                        <span>⏱️ 즉시 투표 마감 (개표 확정)</span>
                      </button>
                    </div>

                    {confirmCloseNow && (
                      <div className="p-2.5 rounded-xl bg-amber-950/60 border border-amber-400/55 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span className="text-amber-100 font-semibold">
                          지금 즉시 투표를 마감하고 최종 개표 결과를 확정하시겠습니까? (이후에도 언제든 마감을 해제할 수 있습니다)
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                          <button
                            type="button"
                            disabled={isProcessingAction}
                            onClick={() => {
                              sounds.playClick();
                              setConfirmCloseNow(false);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            disabled={isProcessingAction}
                            onClick={handleExecuteImmediateClose}
                            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
                          >
                            {isProcessingAction ? '마감 처리 중...' : '즉시 마감 확정'}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-2.5 rounded-xl bg-sky-950/55 border border-sky-400/45 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="text-[11px] text-sky-100 leading-snug">
                      <p className="font-extrabold text-sky-200">
                        현재 마감된 투표소입니다.
                      </p>
                      <p className="text-sky-200/80">
                        위에서 미래 시간·날짜를 선택한 뒤 저장하거나, 우측 버튼으로 즉시 투표를 재오픈할 수 있습니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isProcessingAction || isSaving}
                      onClick={handleExecuteReopenNow}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isProcessingAction
                          ? '재오픈 처리 중...'
                          : '🔄 마감 해제 (투표 진행 중으로 재오픈)'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* ================================================================= */}
            {/* ② 투표 인원수 / 최대 참여 정원 설정 (maxVoters / max_voters)        */}
            {/* ================================================================= */}
            <section className="p-3.5 rounded-xl bg-slate-800/55 border border-slate-700/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400 shrink-0" />
                  <h4 className="text-xs sm:text-[13px] font-extrabold text-white">
                    ② 투표 인원수 · 최대 참여 정원 설정
                  </h4>
                </div>
                <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
                  현재 {totalCurrentVotes}명 투표 참여 중 · 설정 정원:{' '}
                  {isUnlimitedVoters
                    ? '제한 없음'
                    : `${Number.isFinite(parsedNumericMax) && parsedNumericMax >= 1 ? Math.round(parsedNumericMax) : 100}명`}
                </span>
              </div>

              {/* Quick Capacity Chips */}
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {QUICK_MAX_VOTER_PRESETS.map((preset) => {
                  const isUnlimitedChip = preset.value === UNLIMITED_MAX_VOTERS;
                  const active = isUnlimitedChip
                    ? isUnlimitedVoters
                    : !isUnlimitedVoters && Math.round(parsedNumericMax) === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        if (isUnlimitedChip) {
                          setIsUnlimitedVoters(true);
                        } else {
                          setIsUnlimitedVoters(false);
                          setMaxVotersInput(String(preset.value));
                        }
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-sky-500 text-slate-950 border-sky-300 shadow-sm'
                          : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Direct Custom Number Input */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-300">
                  모임 인원수에 맞춰 원하는 숫자를 직접 입력할 수도 있습니다 (예: 19명, 25명)
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={UNLIMITED_MAX_VOTERS - 1}
                    value={isUnlimitedVoters ? '' : maxVotersInput}
                    placeholder={isUnlimitedVoters ? '제한 없음 선택됨' : '직접 입력'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIsUnlimitedVoters(false);
                      setMaxVotersInput(val);
                    }}
                    className="w-36 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold tabular-nums focus:outline-none focus:border-sky-400"
                  />
                  <span className="text-xs font-bold text-slate-300">명</span>
                </div>
              </div>

              {!isUnlimitedVoters &&
                Number.isFinite(parsedNumericMax) &&
                parsedNumericMax >= 1 &&
                parsedNumericMax <= totalCurrentVotes &&
                !isOfficialPoll && (
                  <p className="text-[10.5px] text-amber-300 font-semibold">
                    현재 참여 인원({totalCurrentVotes}명) 이하로 정원을 설정하면 저장 즉시 정원 마감 상태로 전환됩니다.
                  </p>
                )}
            </section>

            {/* ================================================================= */}
            {/* ③ 개표 결과 공개 시점 & 공개 범위(참여코드) & 개설자 관리 PIN      */}
            {/* ================================================================= */}
            <section className="p-3.5 rounded-xl bg-slate-800/55 border border-slate-700/80 space-y-3">
              <div className="flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-sky-400 shrink-0" />
                <h4 className="text-xs sm:text-[13px] font-extrabold text-white">
                  ③ 개표 결과 공개 시점 · 공개 범위 {!isOfficialPoll ? '· 관리 비밀번호' : ''}
                </h4>
              </div>

              {/* Result Visibility Switch */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-slate-300">
                  개표 결과 공개 시점
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setDraftResultVisibility('realtime');
                    }}
                    className={`p-2.5 rounded-lg border text-left transition cursor-pointer flex items-start gap-2 ${
                      draftResultVisibility === 'realtime'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <BarChart3
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        draftResultVisibility === 'realtime' ? 'text-sky-300' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <span className="block text-[11px] font-extrabold">
                        📊 실시간 개표 공개
                      </span>
                      <span className="block text-[10px] text-slate-400 leading-snug">
                        투표 진행 중에도 전광판과 결과창에서 실시간 득표수를 공개합니다.
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setDraftResultVisibility('after_close');
                    }}
                    className={`p-2.5 rounded-lg border text-left transition cursor-pointer flex items-start gap-2 ${
                      draftResultVisibility === 'after_close'
                        ? 'bg-amber-500/20 border-amber-400 text-white'
                        : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Lock
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        draftResultVisibility === 'after_close'
                          ? 'text-amber-300'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <span className="block text-[11px] font-extrabold">
                        🔒 투표 마감 후 공개
                      </span>
                      <span className="block text-[10px] text-slate-400 leading-snug">
                        마감 전까지 후보별 득표수와 순위를 비밀로 유지하고 마감 시 일괄 공개합니다.
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Public vs Private & 4-digit Access Code */}
              <div className="pt-2 border-t border-slate-700/70 space-y-2">
                <span className="block text-[11px] font-bold text-slate-300">
                  투표소 공개 범위 및 참여코드
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setDraftIsPrivate(false);
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      !draftIsPrivate
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                        : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span>🌐 전체 공개 (로비 목록 노출)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setDraftIsPrivate(true);
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      draftIsPrivate
                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                        : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>🔑 비공개 (4자리 참여코드 전용)</span>
                  </button>
                </div>

                {draftIsPrivate && (
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-amber-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-[11px] text-amber-100">
                      <span className="font-bold">모임 전용 4자리 참여코드 (숫자)</span>
                      <span className="block text-[10px] text-slate-400">
                        참여자가 로비 우측 상단 [참여코드]에 이 번호를 입력하거나 초대 링크로 입장합니다.
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={draftAccessCode}
                        onChange={(e) =>
                          setDraftAccessCode(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="예: 2580"
                        className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-400/60 text-center text-xs font-extrabold tracking-widest text-amber-200 tabular-nums focus:outline-none focus:border-amber-300"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          const rand = String(Math.floor(1000 + Math.random() * 9000));
                          setDraftAccessCode(rand);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10.5px] font-bold text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        🎲 자동 생성
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Creator 4-Digit Admin PIN View / Change (Custom Polls Only) */}
              {!isOfficialPoll && (
                <div className="pt-2 border-t border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-200">
                      개설자 관리 비밀번호 (숫자 4자리 확인 · 변경)
                    </span>
                    <span className="block text-[10px] text-slate-400">
                      다른 기기나 브라우저에서 [⚙️ 관리]에 들어갈 때 사용하는 운영자 전용 4자리 PIN입니다.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type={showAdminPinText ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      value={draftAdminPin}
                      onChange={(e) =>
                        setDraftAdminPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="숫자 4자리"
                      className="w-28 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-center text-xs font-extrabold tracking-widest text-sky-200 tabular-nums focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        setShowAdminPinText((prev) => !prev);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                      title={showAdminPinText ? '비밀번호 숨기기' : '비밀번호 보기'}
                      aria-label={showAdminPinText ? '비밀번호 숨기기' : '비밀번호 보기'}
                    >
                      {showAdminPinText ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* ================================================================= */}
            {/* ④ 기본 정보 & 공간 테마 & 후보(포스터/사진/컬러칩) 편집           */}
            {/* ================================================================= */}
            <section className="p-3.5 rounded-xl bg-slate-800/55 border border-slate-700/80 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs sm:text-[13px] font-extrabold text-white">
                  ④ 기본 정보 · 공간 테마 · 후보(포스터/사진/색상) 편집
                </h4>
                <span className="text-[10.5px] text-slate-400">
                  {draftTheme === 'cinema'
                    ? '시네마 영화관 · 2:3 세로 포스터 · 시사회 아바타 복장'
                    : draftTheme === 'winter'
                    ? '겨울 눈 내리는 원목 투표소 · 겨울 코트 복장'
                    : draftTheme === 'photo'
                    ? '원목 투표소 · 사진 액자형 3D 벽보 & 포토 투표용지'
                    : '일반 기본 원목 투표소 · 표준 선거 벽보 & 투표용지'}
                </span>
              </div>

              {/* Theme Switcher */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setDraftTheme('classic');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                    draftTheme === 'classic'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>🏛️ 기본 원목</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setDraftTheme('winter');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                    draftTheme === 'winter'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                      : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Snowflake className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>⛄ 겨울분위기</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setDraftTheme('photo');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                    draftTheme === 'photo'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                      : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>📸 포토 투표소</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setDraftTheme('cinema');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer border whitespace-nowrap ${
                    draftTheme === 'cinema'
                      ? 'bg-rose-900/55 border-amber-400 text-amber-200'
                      : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>🎬 시네마 영화관</span>
                </button>
              </div>

              {/* Poll Title & Description */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    투표소 제목 *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="투표소 제목을 입력해 주세요"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    안건 한줄 설명
                  </label>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="투표소 안내 설명을 입력해 주세요"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {/* Candidate Header Row */}
              <div className="pt-2 border-t border-slate-700/70 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-slate-200">
                    {isCinema
                      ? `상영 후보작 · 포스터 (${draftCandidates.length}편)`
                      : `후보 · 사진 목록 (${draftCandidates.length}개)`}
                  </span>
                  {isCinema && (
                    <button
                      type="button"
                      onClick={handleApplyCinema4Preset}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      <span>🍿 영화모임 4편 정보 채우기</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAutoRecommendAll}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600 text-slate-300 hover:text-white text-[10.5px] font-bold transition cursor-pointer whitespace-nowrap"
                    title="후보 이름에 맞춰 정당명·감독/장르·한줄 공약을 자동 추천합니다"
                  >
                    <Wand2 className="w-3 h-3 text-sky-300 shrink-0" />
                    <span>전체 문구 추천</span>
                  </button>
                </div>

                {draftCandidates.length < 10 ? (
                  <button
                    type="button"
                    onClick={handleAddCandidate}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-600 text-sky-300 hover:text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{isCinema ? '상영작 추가' : '후보 추가'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">최대 10개까지 등록 가능</span>
                )}
              </div>

              {/* Candidate Cards */}
              <div className="space-y-3">
                {draftCandidates.map((cand, idx) => {
                  const fallbackChip = CANDIDATE_COLOR_CHIPS[idx % CANDIDATE_COLOR_CHIPS.length];
                  const activeHex = (cand.accentBg || fallbackChip.hex).toLowerCase();

                  return (
                    <div
                      key={cand.id || idx}
                      onPaste={async (e) => {
                        const file = extractImageFileFromDataTransfer(e.clipboardData);
                        if (!file) return;
                        e.preventDefault();
                        e.stopPropagation();
                        try {
                          const compressed = isCinema
                            ? await compressImageFileToDataUrl(
                                file,
                                320,
                                0.8,
                                480,
                                'contain',
                                '#141722'
                              )
                            : await compressImageFileToDataUrl(file, 360, 0.82);
                          sounds.playClick();
                          handlePosterChange(idx, compressed);
                        } catch (err: any) {
                          setErrorMsg(err?.message || '이미지를 붙여넣는 중 오류가 발생했습니다.');
                        }
                      }}
                      className={`p-3 rounded-xl border space-y-2.5 ${
                        isCinema
                          ? 'bg-slate-950/75 border-amber-500/30'
                          : 'bg-slate-900/75 border-slate-700/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-md text-[11px] font-black text-white shrink-0"
                            style={{
                              backgroundColor: cand.accentBg || fallbackChip.hex,
                            }}
                          >
                            기호 {idx + 1}번
                          </span>
                          <span className="text-[11px] text-emerald-300 font-bold tabular-nums">
                            현재 {cand.votes}표 유지
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleAutoRecommendRow(idx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-[10.5px] font-semibold transition cursor-pointer whitespace-nowrap"
                            title="이 후보의 정당/구분 및 공약 자동 추천"
                          >
                            <Dices className="w-3 h-3 shrink-0" />
                            <span>추천</span>
                          </button>

                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCandidate(idx, -1)}
                            className={`p-1 rounded border text-[10.5px] transition ${
                              idx === 0
                                ? 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed'
                                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white cursor-pointer'
                            }`}
                            title="기호 순서 위로 이동"
                            aria-label="기호 순서 위로 이동"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            disabled={idx === draftCandidates.length - 1}
                            onClick={() => handleMoveCandidate(idx, 1)}
                            className={`p-1 rounded border text-[10.5px] transition ${
                              idx === draftCandidates.length - 1
                                ? 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed'
                                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white cursor-pointer'
                            }`}
                            title="기호 순서 아래로 이동"
                            aria-label="기호 순서 아래로 이동"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>

                          {draftCandidates.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCandidate(idx)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 text-[10.5px] font-semibold transition cursor-pointer whitespace-nowrap"
                              title="이 후보 삭제"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>삭제</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 10-Color Candidate Accent Chip Selector */}
                      <div className="flex items-center justify-between gap-2 flex-wrap px-2 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-400">
                          <Palette className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>후보 상징 색상</span>
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {CANDIDATE_COLOR_CHIPS.map((chip) => {
                            const selected =
                              activeHex === chip.hex.toLowerCase() ||
                              cand.badgeColor === chip.badge;
                            return (
                              <button
                                key={chip.badge}
                                type="button"
                                onClick={() =>
                                  handleSelectCandidateColor(idx, chip.badge, chip.hex)
                                }
                                title={`${chip.label} 색상 선택`}
                                aria-label={`기호 ${idx + 1}번 ${chip.label} 색상 선택`}
                                style={{ backgroundColor: chip.hex }}
                                className={`w-5 h-5 rounded-full transition cursor-pointer flex items-center justify-center ${
                                  selected
                                    ? 'ring-2 ring-white scale-110 shadow'
                                    : 'opacity-70 hover:opacity-100'
                                }`}
                              >
                                {selected && (
                                  <Check className="w-3 h-3 text-white drop-shadow" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                        <input
                          type="text"
                          required
                          value={cand.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCandidates((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                            );
                          }}
                          placeholder={
                            isCinema ? '영화 제목 (예: 가능한 사랑 (2026))' : '후보 이름'
                          }
                          className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-sky-500"
                        />
                        <input
                          type="text"
                          value={cand.party}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCandidates((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, party: val } : item))
                            );
                          }}
                          placeholder={
                            isCinema ? '감독 · 장르 (예: 이창동 감독 · 드라마)' : '정당 · 구분'
                          }
                          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-200 text-xs focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      {isCinema ? (
                        <textarea
                          rows={2}
                          value={cand.subtitle || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCandidates((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, subtitle: val, description: val }
                                  : item
                              )
                            );
                          }}
                          placeholder="영화 줄거리 및 관전 포인트 (투표용지에 줄임표 없이 전체 표시됩니다)"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-amber-400 resize-y"
                        />
                      ) : (
                        <input
                          type="text"
                          value={cand.subtitle || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCandidates((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, subtitle: val, description: val }
                                  : item
                              )
                            );
                          }}
                          placeholder="후보 한줄 공약 · 상세 설명"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-sky-500"
                        />
                      )}

                      <CandidatePosterInput
                        imageUrl={cand.imageUrl}
                        imageCrop={cand.photoDeleted ? undefined : cand.imageCrop}
                        pollTheme={draftTheme}
                        candidateIndex={idx}
                        onImageChange={(dataUrl) => handlePosterChange(idx, dataUrl)}
                        onError={(msg) => setErrorMsg(msg)}
                      />
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ================================================================= */}
            {/* ⑤ 하단 운영 액션 (득표수 0표 초기화 · 투표소 삭제 — 2단계 확인)   */}
            {/* ================================================================= */}
            <section className="p-3.5 rounded-xl bg-slate-800/45 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-xs sm:text-[13px] font-extrabold text-slate-200">
                    ⑤ 운영 초기화 · 투표소 관리 액션
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    실수 방지를 위해 2단계 확인 후에만 실행됩니다.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={isResettingVotes || isSaving || isProcessingAction}
                    onClick={() => {
                      sounds.playClick();
                      setConfirmDeletePoll(false);
                      setIsResetVotesPanelOpen((prev) => {
                        const next = !prev;
                        if (!next) setResetVotesChecked(false);
                        return next;
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-950/70 border border-amber-500/45 text-amber-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>🔄 득표수 0표로 초기화</span>
                  </button>

                  {!isOfficialPoll && onDeletePoll && (
                    <button
                      type="button"
                      disabled={isProcessingAction || isSaving || isResettingVotes}
                      onClick={() => {
                        sounds.playClick();
                        setIsResetVotesPanelOpen(false);
                        setResetVotesChecked(false);
                        setConfirmDeletePoll((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>🗑️ 투표소 삭제</span>
                    </button>
                  )}
                </div>
              </div>

              {isResetVotesPanelOpen && (
                <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-500/50 space-y-2.5 text-xs">
                  <label className="flex items-start gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={resetVotesChecked}
                      onChange={(e) => setResetVotesChecked(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-400 rounded cursor-pointer shrink-0"
                    />
                    <span className="text-amber-100 font-semibold leading-snug">
                      현재 투표소의 누적 투표 기록(총 {totalCurrentVotes}표)을 DB에서 모두 삭제하고, 전체 후보의 득표수를 0표로 초기화하는 것을 확인했습니다.
                    </span>
                  </label>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isResettingVotes}
                      onClick={() => {
                        sounds.playClick();
                        setIsResetVotesPanelOpen(false);
                        setResetVotesChecked(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={!resetVotesChecked || isResettingVotes}
                      onClick={handleExecuteResetVotesToZero}
                      className={`px-3.5 py-1.5 rounded-lg text-[11px] font-extrabold transition whitespace-nowrap ${
                        !resetVotesChecked || isResettingVotes
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                      }`}
                    >
                      {isResettingVotes ? '0표 초기화 중...' : '0표로 즉시 초기화 확정'}
                    </button>
                  </div>
                </div>
              )}

              {!isOfficialPoll && confirmDeletePoll && (
                <div className="p-3 rounded-xl bg-rose-950/75 border border-rose-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <span className="text-rose-100 font-semibold leading-snug">
                    이 투표소와 누적 투표 기록을 영구 삭제하고 전체 로비로 이동하시겠습니까?
                  </span>
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={() => {
                        sounds.playClick();
                        setConfirmDeletePoll(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={handleConfirmDeletePoll}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                    >
                      {isProcessingAction ? '삭제 중...' : '영구 삭제 확인'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {politicalCheck.hasForbidden && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  정치인 성명 또는 선거 키워드('{politicalCheck.keyword}')가 포함되어 있어 저장할 수 없습니다.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-200 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Sticky Bottom Footer */}
          <div className="shrink-0 flex items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-900">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
            >
              닫기
            </button>
            <button
              type="submit"
              disabled={isSaving || isProcessingAction || isResettingVotes || politicalCheck.hasForbidden}
              className={`inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                isSaving || isProcessingAction || isResettingVotes || politicalCheck.hasForbidden
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : isOfficialPoll || isCinema
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg cursor-pointer active:scale-95'
                  : 'bg-sky-500 hover:bg-sky-400 text-white shadow-lg cursor-pointer active:scale-95'
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {isSaving
                  ? '변경사항 DB 반영 중...'
                  : '수정사항 저장 (기존 득표수 100% 유지)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
