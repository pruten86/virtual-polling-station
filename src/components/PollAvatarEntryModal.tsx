import React, { useState, useEffect, useRef } from 'react';
import {
  AvatarType,
  AVATAR_TYPES,
  AVATAR_META,
  AVATAR_STORAGE_KEY,
  NICKNAME_STORAGE_KEY,
  normalizeAvatarType,
  PollStation,
} from '../types';
import { sounds } from '../sound';
import { AvatarIllustration } from './AvatarIllustration';
import { generateRandomNickname } from '../data/presetPolls';
import { isPollOwnerOrAdmin } from '../lib/voteverseBackend';
import type { AvatarOutfitTheme } from '../scene/avatar';
import { ArrowLeft, Dices, Lock, Unlock, X } from 'lucide-react';

const CINEMA_DRESS_LABELS: Record<AvatarType, string> = {
  male_1: '클래식 턱시도',
  male_2: '화이트 턱시도',
  male_3: '네이비 턱시도',
  female_1: '골드 드레스',
  female_2: '에메랄드 드레스',
  female_3: '로즈 드레스',
};

interface PollAvatarEntryModalProps {
  poll: PollStation;
  mode?: 'entry' | 'change';
  initialNickname: string;
  currentAvatarType: AvatarType;
  authUserId?: string | null;
  isPrivateUnlocked: boolean;
  onUnlockPrivatePoll: (pollId: string) => void;
  onBackToLobby: () => void;
  onCloseChange?: () => void;
  onSelectAvatarAndSpawn: (nickname: string, avatarType: AvatarType, poll: PollStation) => void;
  onApplyAvatarChange?: (nickname: string, avatarType: AvatarType) => void;
}

export const PollAvatarEntryModal: React.FC<PollAvatarEntryModalProps> = ({
  poll,
  mode = 'entry',
  initialNickname,
  currentAvatarType,
  authUserId,
  isPrivateUnlocked,
  onUnlockPrivatePoll,
  onBackToLobby,
  onCloseChange,
  onSelectAvatarAndSpawn,
  onApplyAvatarChange,
}) => {
  const isChangeMode = mode === 'change';
  const activeWornAvatar = normalizeAvatarType(currentAvatarType);

  const [nickname, setNickname] = useState<string>(() => {
    if (initialNickname && initialNickname.trim()) return initialNickname.trim();
    try {
      const saved = localStorage.getItem(NICKNAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore
    }
    return generateRandomNickname();
  });

  useEffect(() => {
    if (initialNickname && initialNickname.trim()) {
      setNickname(initialNickname.trim());
    }
  }, [initialNickname, isChangeMode]);

  const [lastSavedAvatar, setLastSavedAvatar] = useState<AvatarType>(() => {
    if (currentAvatarType) return normalizeAvatarType(currentAvatarType);
    try {
      return normalizeAvatarType(localStorage.getItem(AVATAR_STORAGE_KEY));
    } catch {
      return 'male_1';
    }
  });

  useEffect(() => {
    if (currentAvatarType) {
      setLastSavedAvatar(normalizeAvatarType(currentAvatarType));
    }
  }, [currentAvatarType]);

  // Allow Esc key to cancel & close in 'change' mode without disturbing 3D room state
  useEffect(() => {
    if (!isChangeMode) return;
    const handleEscKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        sounds.playClick();
        onCloseChange?.();
      }
    };
    window.addEventListener('keydown', handleEscKey, true);
    return () => {
      window.removeEventListener('keydown', handleEscKey, true);
    };
  }, [isChangeMode, onCloseChange]);

  // Private poll 4-digit code gate (strictly skipped when already inside the room in 'change' mode)
  const [accessCodeInput, setAccessCodeInput] = useState<string>('');
  const [accessCodeError, setAccessCodeError] = useState<string | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAccessCodeInput('');
    setAccessCodeError(null);
  }, [poll.id]);

  const isPrivatePoll = poll.category === 'private' || Boolean(poll.accessCode?.trim());
  const isOwner = isPollOwnerOrAdmin(poll, authUserId);
  const requiresAccessCode =
    !isChangeMode &&
    isPrivatePoll &&
    Boolean(poll.accessCode?.trim()) &&
    !isPrivateUnlocked &&
    !isOwner;
  const isCinemaPremiere = poll.theme === 'cinema' && poll.id !== 'poll-winter-snacks';
  const entryOutfitTheme: AvatarOutfitTheme =
    poll.id === 'poll-winter-snacks' ? 'winter' : isCinemaPremiere ? 'cinema' : 'default';

  const handleAccessCodeChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setAccessCodeInput(digits);
    if (accessCodeError) setAccessCodeError(null);

    const expected = (poll.accessCode || '').trim();
    if (expected && digits.length === 4) {
      if (digits === expected) {
        sounds.playClick();
        onUnlockPrivatePoll(poll.id);
        setAccessCodeError(null);
      } else {
        sounds.playWarning();
        setAccessCodeError('4자리 입장 코드가 일치하지 않습니다.');
      }
    }
  };

  const handleRollNickname = () => {
    sounds.playClick();
    const rolled = generateRandomNickname();
    setNickname(rolled);
    if (!isChangeMode) {
      try {
        localStorage.setItem(NICKNAME_STORAGE_KEY, rolled);
      } catch {
        // ignore
      }
    }
  };

  // One-click avatar card handler: immediately closes popup & spawns (entry) or hot-swaps in place (change)!
  const handleAvatarClick = (avatarId: AvatarType) => {
    if (requiresAccessCode) {
      const expected = (poll.accessCode || '').trim();
      const entered = accessCodeInput.trim();
      if (!entered || entered !== expected) {
        sounds.playWarning();
        setAccessCodeError('먼저 4자리 입장 코드를 입력해 주세요.');
        codeInputRef.current?.focus();
        return;
      }
      onUnlockPrivatePoll(poll.id);
    }

    const finalNickname = nickname.trim() || generateRandomNickname();
    try {
      localStorage.setItem(NICKNAME_STORAGE_KEY, finalNickname);
      localStorage.setItem(AVATAR_STORAGE_KEY, avatarId);
    } catch {
      // ignore
    }

    setLastSavedAvatar(avatarId);
    if (isChangeMode && onApplyAvatarChange) {
      onApplyAvatarChange(finalNickname, avatarId);
    } else {
      onSelectAvatarAndSpawn(finalNickname, avatarId, poll);
    }
  };

  // Pressing Enter in nickname input in 'change' mode immediately applies nickname + current worn avatar
  const handleNicknameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (isChangeMode) {
        handleAvatarClick(activeWornAvatar);
      } else if (!requiresAccessCode) {
        handleAvatarClick(lastSavedAvatar);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 bg-black/20"
      onClick={(e) => {
        if (isChangeMode && e.target === e.currentTarget) {
          sounds.playClick();
          onCloseChange?.();
        }
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-slate-900/82 backdrop-blur-sm border border-white/15 shadow-2xl p-4 sm:p-5 text-slate-100 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Row: Clean 1-line guidance + [← 로비] (entry) or [✕ 닫기] (change) */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className="text-xs sm:text-sm font-bold text-white tracking-tight">
            {isChangeMode ? (
              '변경할 아바타를 클릭하면 현재 위치에서 바로 적용됩니다'
            ) : (
              <>
                {isCinemaPremiere && (
                  <span className="text-amber-300 mr-1.5">🎬 시사회 드레스코드 ·</span>
                )}
                사용할 아바타를 선택하면 바로 생성됩니다
              </>
            )}
          </p>
          {isChangeMode ? (
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onCloseChange?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-slate-300 hover:text-white text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
              title="변경하지 않고 닫기 (Esc)"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>닫기</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onBackToLobby();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 text-slate-300 hover:text-white text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3 h-3 shrink-0" />
              <span>로비</span>
            </button>
          )}
        </div>

        {/* Private Poll Compact 4-Digit Code Gate (Only shown in entry mode when unverified) */}
        {!isChangeMode && isPrivatePoll && requiresAccessCode && (
          <div className="mb-3 rounded-xl bg-amber-950/60 border border-amber-400/50 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-private-code"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>입장 코드 4자리</span>
              </label>
              <input
                ref={codeInputRef}
                id="quick-private-code"
                type="text"
                inputMode="numeric"
                autoFocus
                maxLength={4}
                value={accessCodeInput}
                onChange={(e) => handleAccessCodeChange(e.target.value)}
                placeholder="0000"
                className="w-28 px-2.5 py-1 bg-slate-950/90 border border-amber-400/60 rounded-lg text-amber-200 font-mono text-sm font-bold tracking-[0.3em] text-center focus:outline-none focus:border-amber-300"
              />
            </div>
            {accessCodeError && (
              <p className="text-[11px] text-rose-300 font-semibold mt-1">{accessCodeError}</p>
            )}
          </div>
        )}

        {!isChangeMode && isPrivatePoll && !requiresAccessCode && (
          <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 px-0.5">
            <Unlock className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>비공개 코드 확인됨 · 아바타를 클릭하면 즉시 생성됩니다</span>
          </div>
        )}

        {/* Slim 1-Line Nickname Bar */}
        <div className="flex items-center gap-1.5 mb-3">
          <input
            type="text"
            value={nickname}
            maxLength={32}
            onChange={(e) => setNickname(e.target.value)}
            onKeyDown={handleNicknameKeyDown}
            aria-label="선거인 닉네임"
            placeholder="닉네임 입력 (Enter로 바로 적용)"
            className="flex-1 min-w-0 px-3 py-1.5 bg-slate-950/75 border border-slate-600/80 rounded-xl text-white font-semibold text-xs sm:text-sm focus:outline-none focus:border-sky-400 transition"
          />
          <button
            type="button"
            onClick={handleRollNickname}
            title="랜덤 닉네임 변경"
            aria-label="랜덤 닉네임 변경"
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-800/90 hover:bg-sky-500/25 border border-slate-600/80 hover:border-sky-400/60 text-sky-300 transition active:scale-95 cursor-pointer shrink-0"
          >
            <Dices className="w-4 h-4" />
          </button>
        </div>

        {/* 6 Clay Avatars — One-Click Instant Spawn / In-Place Change Grid */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
          {AVATAR_TYPES.map((avatarId) => {
            const meta = AVATAR_META[avatarId];
            const isRecent = lastSavedAvatar === avatarId;
            const isCurrentlyWorn = isChangeMode && activeWornAvatar === avatarId;
            const actionVerb = isChangeMode ? '바로 변경' : '바로 생성';

            return (
              <button
                key={avatarId}
                type="button"
                onClick={() => handleAvatarClick(avatarId)}
                title={
                  isCinemaPremiere
                    ? `${meta.shortName} (${CINEMA_DRESS_LABELS[avatarId]}) 클릭하여 ${actionVerb}`
                    : `${meta.shortName} 클릭하여 ${actionVerb}`
                }
                className={`group relative py-2.5 px-1.5 rounded-xl flex flex-col items-center justify-center border text-center transition-all duration-150 cursor-pointer active:scale-95 ${
                  requiresAccessCode
                    ? 'bg-slate-800/45 border-slate-700/60 opacity-65 hover:opacity-90'
                    : isCurrentlyWorn
                    ? 'bg-emerald-950/65 border-2 border-emerald-400 ring-2 ring-emerald-400/35 hover:bg-emerald-900/75 hover:border-emerald-300 hover:-translate-y-0.5 shadow-lg shadow-emerald-500/15'
                    : isCinemaPremiere
                    ? isRecent
                      ? 'bg-rose-950/65 border-amber-400/85 hover:bg-rose-900/75 hover:border-amber-300 hover:-translate-y-0.5 shadow-md'
                      : 'bg-slate-800/70 border-amber-500/35 hover:bg-rose-950/60 hover:border-amber-400 hover:-translate-y-0.5'
                    : isRecent
                    ? 'bg-sky-950/55 border-sky-400/80 hover:bg-sky-900/70 hover:border-sky-300 hover:-translate-y-0.5 shadow-md'
                    : 'bg-slate-800/65 border-slate-700/80 hover:bg-sky-950/60 hover:border-sky-400 hover:-translate-y-0.5'
                }`}
              >
                {isCurrentlyWorn && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-emerald-400 text-slate-950 text-[9.5px] font-extrabold leading-none shadow whitespace-nowrap">
                    착용 중
                  </span>
                )}
                <div
                  className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden shrink-0 border-2 group-hover:scale-105 transition-transform ${
                    isCurrentlyWorn
                      ? 'border-emerald-300 group-hover:border-emerald-200'
                      : isCinemaPremiere
                      ? 'border-amber-400/70 group-hover:border-amber-300'
                      : 'border-slate-600/80 group-hover:border-sky-300'
                  }`}
                >
                  <AvatarIllustration
                    avatarType={avatarId}
                    outfitTheme={entryOutfitTheme}
                    className="w-full h-full"
                  />
                </div>
                <span className="text-[11px] font-bold text-slate-100 group-hover:text-white whitespace-nowrap mt-1.5 leading-tight">
                  {meta.shortName}
                </span>
                {isCinemaPremiere && (
                  <span className="text-[9.5px] font-semibold text-amber-300/90 whitespace-nowrap mt-0.5 leading-none">
                    {CINEMA_DRESS_LABELS[avatarId]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
