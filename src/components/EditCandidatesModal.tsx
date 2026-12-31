import React, { useMemo, useState } from 'react';
import { Candidate, PollStation, PollTheme, normalizePollTheme } from '../types';
import { sounds } from '../sound';
import {
  checkPoliticalContent,
  isPollPermanent,
} from '../data/presetPolls';
import { FEATURED_TOLERANCE_CINEMA_TEMPLATE } from '../utils/pollTemplates';
import {
  isProtectedOfficialPoll,
  resetPollVotesToZero,
  updatePollCandidates,
} from '../lib/voteverseBackend';
import { CandidatePosterInput } from './CreatePollModal';
import {
  compressImageFileToDataUrl,
  extractImageFileFromDataTransfer,
  getCinemaPresetPosterDataUrl,
} from '../utils/candidateImage';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Camera,
  Check,
  Crown,
  Film,
  Plus,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  TimerOff,
  Trash2,
  X,
} from 'lucide-react';

export interface SavedPollEditResult {
  candidates: Candidate[];
  title: string;
  description: string;
  theme: PollTheme;
}

export interface EditCandidatesModalProps {
  poll: PollStation;
  verifiedPin?: string;
  isMasterAdmin?: boolean;
  isPollClosed?: boolean;
  onClosePollNow?: () => Promise<void> | void;
  onDeletePoll?: () => Promise<void> | void;
  onVotesReset?: (zeroedCandidates: Candidate[]) => void;
  onSaved: (result: SavedPollEditResult) => void;
  onClose: () => void;
}

interface EditableCandidate extends Candidate {
  photoDeleted?: boolean;
}

const BADGE_PALETTE = [
  'blue',
  'teal',
  'amber',
  'purple',
  'rose',
  'emerald',
  'indigo',
  'orange',
];

const ACCENT_PALETTE = [
  '#0284C7',
  '#0F766E',
  '#D97706',
  '#7C3AED',
  '#E11D48',
  '#10B981',
  '#4F46E5',
  '#EA580C',
];

export const EditCandidatesModal: React.FC<EditCandidatesModalProps> = ({
  poll,
  verifiedPin,
  isMasterAdmin = false,
  isPollClosed = false,
  onClosePollNow,
  onDeletePoll,
  onVotesReset,
  onSaved,
  onClose,
}) => {
  const isOfficialPoll = isProtectedOfficialPoll(poll);
  const isPermanent = isPollPermanent(poll);

  const [draftTitle, setDraftTitle] = useState<string>(() => poll.title || '');
  const [draftDescription, setDraftDescription] = useState<string>(() => poll.description || '');
  const [draftTheme, setDraftTheme] = useState<PollTheme>(() =>
    normalizePollTheme(poll.theme, poll.id)
  );

  const isCinema = draftTheme === 'cinema';

  const [draftCandidates, setDraftCandidates] = useState<EditableCandidate[]>(() =>
    poll.candidates.map((c, idx) => ({
      ...c,
      symbolNumber: c.symbolNumber || idx + 1,
      party: c.party || (isCinema ? `상영 후보 ${idx + 1}번` : `기호 ${idx + 1}번`),
      subtitle: c.subtitle ?? c.description ?? '',
      description: c.subtitle ?? c.description ?? '',
      badgeColor: c.badgeColor || BADGE_PALETTE[idx % BADGE_PALETTE.length],
      accentBg: c.accentBg || ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
      votes: Number(c.votes) || 0,
      photoDeleted: false,
    }))
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<'none' | 'close' | 'delete'>('none');
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);

  // Separate 2-step 0-vote reset confirmation state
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
        return {
          id: existing?.id || `${poll.id}-c${idx + 1}`,
          symbolNumber: idx + 1,
          title: choice.title,
          party: choice.party,
          subtitle: choice.subtitle,
          description: choice.subtitle,
          badgeColor: choice.badgeColor || BADGE_PALETTE[idx % BADGE_PALETTE.length],
          accentBg: choice.accentBg || ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
          votes: existing ? Number(existing.votes) || 0 : 0,
          imageUrl: existing?.imageUrl || presetPosters[idx] || undefined,
          photoDeleted: false,
        };
      })
    );
  };

  const handleAddCandidate = () => {
    if (draftCandidates.length >= 10) return;
    sounds.playClick();
    setErrorMsg(null);
    const nextIdx = draftCandidates.length;
    setDraftCandidates((prev) => [
      ...prev,
      {
        id: `${poll.id}-c${nextIdx + 1}-${Date.now().toString(36)}`,
        symbolNumber: nextIdx + 1,
        title: '',
        party: isCinema ? '감독 · 장르' : `기호 ${nextIdx + 1}번`,
        subtitle: '',
        description: '',
        badgeColor: BADGE_PALETTE[nextIdx % BADGE_PALETTE.length],
        accentBg: ACCENT_PALETTE[nextIdx % ACCENT_PALETTE.length],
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
          adminPin: verifiedPin?.trim() || undefined,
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

  const handleConfirmOperatorAction = async () => {
    if (isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      if (confirmAction === 'close' && onClosePollNow) {
        await onClosePollNow();
        setConfirmAction('none');
      } else if (confirmAction === 'delete' && onDeletePoll) {
        await onDeletePoll();
      }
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
      adminPin: verifiedPin?.trim() || undefined,
      basePoll: poll,
      isMasterAdmin,
      deletedPhotoIds,
      pollMeta: {
        title: cleanPollTitle,
        description: cleanPollDesc,
        theme: draftTheme,
      },
    });

    setIsSaving(false);

    if (!res.success) {
      sounds.playWarning();
      setErrorMsg(res.error || '투표소 및 후보 사진 저장에 실패했습니다.');
      return;
    }

    sounds.playChime();
    onSaved({
      candidates: res.candidates,
      title: res.pollMeta?.title ?? cleanPollTitle,
      description: res.pollMeta?.description ?? cleanPollDesc,
      theme: res.pollMeta?.theme ?? draftTheme,
    });
  };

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
                  ? '공식 투표소 통합 수정 · 후보 사진 관리 (마스터 운영자)'
                  : '투표소 · 후보 사진 및 정보 통합 관리'}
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3.5">
            {/* Zero Vote-Loss Guarantee Banner */}
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-bold text-emerald-200">
                  {isOfficialPoll ? '마스터 운영자 인증 완료' : '운영자 인증 완료'} · 저장 시 기존 득표수({totalCurrentVotes}표)와 투표 기록은 100% 그대로 보존됩니다.
                </p>
                <p className="text-[11px] text-emerald-300/85">
                  {isCinema
                    ? '첨부한 세로 2:3 포스터(.webp, .jpg, .png)는 잘림(크롭) 없이 원본 비율 그대로 DB와 3D LED 포스터 월·투표용지에 반영됩니다.'
                    : '교체·첨부한 사진(.webp, .jpg, .png)은 비율 왜곡 없이 선명하게 압축되어 DB, 3D 벽보, 포토 투표용지에 즉시 영구 저장됩니다.'}
                </p>
              </div>
            </div>

            {statusNotice && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-950/80 border border-sky-400/50 text-sky-200 text-xs font-bold">
                <Check className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{statusNotice}</span>
              </div>
            )}

            {/* Poll Metadata Editor: Title, Description, Spatial/Visual Theme */}
            <div className="p-3 rounded-xl bg-slate-800/55 border border-slate-700/80 space-y-2.5">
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

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-300">
                    투표소 공간 · 시각 테마
                  </span>
                  <span className="text-[10.5px] text-slate-400">
                    {draftTheme === 'cinema'
                      ? '시네마 영화관 · 2:3 세로 포스터 · 시사회 아바타 복장'
                      : draftTheme === 'winter'
                      ? '겨울 눈 내리는 원목 투표소 · 겨울 아바타 코트 복장'
                      : draftTheme === 'photo'
                      ? '원목 투표소 · 후보 사진 액자형 3D 벽보 & 포토 투표용지'
                      : '일반 기본 원목 투표소 · 표준 선거 벽보 & 투표용지'}
                  </span>
                </div>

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
              </div>
            </div>

            {/* Candidate Header Row: Cinema 4-Movie One-Click Fill + Add Candidate */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-200">
                  {isCinema
                    ? `상영 후보작 · 포스터 목록 (${draftCandidates.length}편)`
                    : `후보 · 사진 목록 (${draftCandidates.length}개)`}
                </span>
                {isCinema && (
                  <button
                    type="button"
                    onClick={handleApplyCinema4Preset}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    <span>🍿 이번 영화모임 4편 정보 채우기</span>
                  </button>
                )}
              </div>

              {draftCandidates.length < 10 ? (
                <button
                  type="button"
                  onClick={handleAddCandidate}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 hover:text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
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
              {draftCandidates.map((cand, idx) => (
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
                      : 'bg-slate-800/60 border-slate-700/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span
                        className="px-2 py-0.5 rounded-md text-[11px] font-black text-white shrink-0"
                        style={{
                          backgroundColor:
                            cand.accentBg || ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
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
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-sky-500"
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
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-200 text-xs focus:outline-none focus:border-amber-400"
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
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-amber-400 resize-y"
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
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-sky-500"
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
              ))}
            </div>

            {/* Optional Separate Section: 2-Step Full Vote Record & Tally 0-Vote Reset */}
            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-xs font-bold text-slate-200">
                    투표 기록 · 득표수 초기화 (선택 실행)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    새 주제로 투표를 다시 시작할 때만 누적 투표 기록과 득표수를 0표로 초기화합니다.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isResettingVotes || isSaving || isProcessingAction}
                  onClick={() => {
                    sounds.playClick();
                    setIsResetVotesPanelOpen((prev) => {
                      const next = !prev;
                      if (!next) setResetVotesChecked(false);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-950/70 border border-amber-500/45 text-amber-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>🔄 투표 기록 및 득표수 0표로 초기화하기</span>
                </button>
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
            </div>

            {/* Operator Station Management Section (Early Close & Poll Deletion — Custom Polls Only) */}
            {!isOfficialPoll && (onClosePollNow || onDeletePoll) && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">
                      투표소 운영 관리 (조기 마감 · 삭제)
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      투표를 즉시 마감해 최종 결과를 확정하거나, 투표소를 완전히 삭제할 수 있습니다.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {onClosePollNow && !isPermanent && (
                      <button
                        type="button"
                        disabled={isPollClosed || isProcessingAction}
                        onClick={() => {
                          sounds.playClick();
                          setConfirmAction((prev) => (prev === 'close' ? 'none' : 'close'));
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                          isPollClosed
                            ? 'bg-slate-800/80 border border-slate-700 text-slate-500 cursor-not-allowed'
                            : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 cursor-pointer'
                        }`}
                      >
                        <TimerOff className="w-3.5 h-3.5 shrink-0" />
                        <span>{isPollClosed ? '이미 마감된 투표소' : '투표 조기 마감'}</span>
                      </button>
                    )}

                    {onDeletePoll && (
                      <button
                        type="button"
                        disabled={isProcessingAction}
                        onClick={() => {
                          sounds.playClick();
                          setConfirmAction((prev) => (prev === 'delete' ? 'none' : 'delete'));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>투표소 삭제</span>
                      </button>
                    )}
                  </div>
                </div>

                {confirmAction !== 'none' && (
                  <div className="p-3 rounded-xl bg-rose-950/75 border border-rose-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                    <span className="text-rose-100 font-semibold leading-snug">
                      {confirmAction === 'close'
                        ? '지금 즉시 투표를 조기 마감하고 최종 개표 결과를 확정하시겠습니까?'
                        : '이 투표소와 누적 투표 기록을 삭제하고 전체 로비로 나가시겠습니까?'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        disabled={isProcessingAction}
                        onClick={() => {
                          sounds.playClick();
                          setConfirmAction('none');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        disabled={isProcessingAction}
                        onClick={handleConfirmOperatorAction}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                      >
                        {isProcessingAction
                          ? '처리 중...'
                          : confirmAction === 'close'
                          ? '즉시 마감 확정'
                          : '영구 삭제 확인'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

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
                  : '투표소 · 후보 사진 변경사항 저장 (득표수 유지)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
