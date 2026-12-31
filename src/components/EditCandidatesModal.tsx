import React, { useMemo, useState } from 'react';
import { Candidate, PollStation, normalizePollTheme } from '../types';
import { sounds } from '../sound';
import {
  checkPoliticalContent,
  FEATURED_CINEMA_POLL_ID,
} from '../data/presetPolls';
import { FEATURED_TOLERANCE_CINEMA_TEMPLATE } from '../utils/pollTemplates';
import {
  isPollOwnerOrAdmin,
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
  Check,
  Film,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

export interface EditCandidatesModalProps {
  poll: PollStation;
  authUserId?: string | null;
  onSaved: (updatedCandidates: Candidate[]) => void;
  onClose: () => void;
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
  authUserId,
  onSaved,
  onClose,
}) => {
  const pollTheme = normalizePollTheme(poll.theme);
  const isCinema = pollTheme === 'cinema';
  const isAlreadyAuthorized = isPollOwnerOrAdmin(poll, authUserId);

  const [adminPin, setAdminPin] = useState<string>('');
  const [draftCandidates, setDraftCandidates] = useState<Candidate[]>(() =>
    poll.candidates.map((c, idx) => ({
      ...c,
      symbolNumber: c.symbolNumber || idx + 1,
      party: c.party || (isCinema ? `상영 후보 ${idx + 1}번` : `기호 ${idx + 1}번`),
      subtitle: c.subtitle ?? c.description ?? '',
      description: c.subtitle ?? c.description ?? '',
      badgeColor: c.badgeColor || BADGE_PALETTE[idx % BADGE_PALETTE.length],
      accentBg: c.accentBg || ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
      votes: Number(c.votes) || 0,
    }))
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const politicalCheck = useMemo(() => {
    const texts: string[] = [];
    for (const c of draftCandidates) {
      texts.push(c.title, c.party, c.subtitle || '');
    }
    return checkPoliticalContent(texts);
  }, [draftCandidates]);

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
      },
    ]);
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
    setDraftCandidates((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              imageUrl: dataUrl,
              imageCrop: undefined,
            }
          : item
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!isAlreadyAuthorized && poll.adminPin && adminPin.trim().length < 4) {
      sounds.playWarning();
      setErrorMsg('개설자 관리 비밀번호 4자리를 입력해 주세요.');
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

    const res = await updatePollCandidates(poll.id, draftCandidates, {
      adminPin: adminPin.trim() || undefined,
      basePoll: poll,
    });

    setIsSaving(false);

    if (!res.success) {
      sounds.playWarning();
      setErrorMsg(res.error || '포스터·후보 정보 저장에 실패했습니다.');
      return;
    }

    sounds.playChime();
    onSaved(res.candidates);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-5 bg-slate-950/88 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden text-slate-100 ${
          isCinema
            ? 'bg-slate-900 border-amber-400/45'
            : 'bg-slate-900 border-slate-700/90'
        }`}
      >
        {/* Top Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                isCinema
                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                  : 'bg-sky-500/15 border-sky-400/45 text-sky-300'
              }`}
            >
              <Film className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                🖼️ {isCinema ? '시네마 포스터 · 상영 후보작 수정' : '포스터 · 후보 정보 수정'}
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
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3">
            {/* Zero Vote-Loss Guarantee Banner */}
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-xs text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-bold text-emerald-200">
                  기존 득표수와 투표 기록은 초기화되지 않고 100% 그대로 유지됩니다.
                </p>
                <p className="text-[11px] text-emerald-300/85">
                  {isCinema
                    ? '첨부한 포스터(.webp, .jpg, .png)는 잘림(크롭) 없이 원본 비율 그대로 3D LED 포스터 월과 투표용지에 즉시 반영됩니다.'
                    : '변경된 이미지와 후보 설명은 3D 벽보와 투표용지에 즉시 반영됩니다.'}
                </p>
              </div>
            </div>

            {/* Admin PIN verification when opening from another browser/device */}
            {!isAlreadyAuthorized && poll.adminPin && (
              <div className="p-3 rounded-xl bg-slate-950/80 border border-amber-400/40 space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                  <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>개설자 관리 비밀번호 (4자리 숫자)</span>
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={adminPin}
                    onChange={(e) => {
                      setAdminPin(e.target.value.replace(/\D/g, ''));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="4자리 비밀번호 입력"
                    className="w-44 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono text-sm tracking-widest focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[11px] text-slate-400">
                    {poll.id === FEATURED_CINEMA_POLL_ID
                      ? '기본 시네마 투표소 관리 번호: 1234'
                      : '투표소 개설 시 설정한 4자리 관리 비밀번호'}
                  </span>
                </div>
              </div>
            )}

            {/* Top Action Row: Cinema 4-Movie One-Click Fill + Add Candidate */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-200">
                  {isCinema
                    ? `상영 후보작 목록 (${draftCandidates.length}편)`
                    : `후보 목록 (${draftCandidates.length}개)`}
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
                        : await compressImageFileToDataUrl(file, 240, 0.72);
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
                    pollTheme={pollTheme}
                    candidateIndex={idx}
                    onImageChange={(dataUrl) => handlePosterChange(idx, dataUrl)}
                    onError={(msg) => setErrorMsg(msg)}
                  />
                </div>
              ))}
            </div>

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
              취소
            </button>
            <button
              type="submit"
              disabled={isSaving || politicalCheck.hasForbidden}
              className={`inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                isSaving || politicalCheck.hasForbidden
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : isCinema
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg cursor-pointer active:scale-95'
                  : 'bg-sky-500 hover:bg-sky-400 text-white shadow-lg cursor-pointer active:scale-95'
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {isSaving
                  ? '포스터 및 후보 반영 중...'
                  : '포스터 · 후보 변경사항 저장 (득표수 유지)'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
