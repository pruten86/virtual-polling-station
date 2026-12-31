import React, { useState } from 'react';
import {
  StationZone,
  ResultVisibility,
  PollTheme,
  normalizeResultVisibility,
  isUnlimitedMaxVoters,
} from '../types';
import { EmoteId } from '../scene/avatar';
import {
  formatClosedDateTimeKorean,
  formatScheduledDeadlineKorean,
} from '../data/presetPolls';
import { sounds } from '../sound';
import {
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  FileCheck,
  RotateCcw,
  Sparkles,
  HelpCircle,
  Keyboard,
  Vote,
  Layers,
  BarChart3,
  Link2,
  Settings,
} from 'lucide-react';

interface CollapsibleHUDProps {
  currentStep: number; // 1: Desk, 2: Booth, 3: Box, 4: Billboard
  activeZoneNear: StationZone | null;
  onInteract: () => void;
  hasVoted: boolean;
  isClosed?: boolean;
  winnerSummaryText?: string;
  onOpenCertificate: () => void;
  onOpenResults: () => void;
  onReset: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  nickname: string;
  pollTitle?: string;
  pollTheme?: PollTheme;
  onOpenLobby?: () => void;
  onCopyInviteLink?: () => void;
  onOpenAvatarChange?: () => void;
  showOperatorManage?: boolean;
  onOpenOperatorManage?: () => void;
  isMasterAdmin?: boolean;
  onToggleMasterAdmin?: () => void;
  totalVoters?: number;
  maxVoters?: number;
  isOfficial?: boolean;
  isPermanent?: boolean;
  expiresAt?: number;
  resultVisibility?: ResultVisibility;
  activeChannelIndex?: number;
  channelVotes?: number;
  cumulativeVotes?: number;
  onlineCount?: number;
  isRealtimeConnected?: boolean;
  onSendEmote?: (emoji: string, label: string, emoteId: EmoteId) => void;
}

const NEUTRAL_EMOTES: Array<{ id: EmoteId; emoji: string; label: string }> = [
  { id: 'hello', emoji: '😊', label: '반가워요' },
  { id: 'clap', emoji: '👏', label: '박수' },
  { id: 'think', emoji: '🤔', label: '신중고민' },
  { id: 'voted', emoji: '🗳️', label: '투표완료!' },
];

export const CollapsibleHUD: React.FC<CollapsibleHUDProps> = ({
  currentStep,
  activeZoneNear,
  onInteract,
  hasVoted,
  isClosed = false,
  winnerSummaryText = '',
  onOpenCertificate,
  onOpenResults,
  onReset,
  isMuted,
  onToggleMute,
  nickname,
  pollTitle,
  pollTheme = 'classic',
  onOpenLobby,
  onCopyInviteLink,
  onOpenAvatarChange,
  showOperatorManage = false,
  onOpenOperatorManage,
  isMasterAdmin = false,
  onToggleMasterAdmin,
  totalVoters,
  maxVoters,
  isOfficial,
  isPermanent = false,
  expiresAt,
  resultVisibility = 'realtime',
  activeChannelIndex = 1,
  channelVotes = 0,
  cumulativeVotes = 0,
  onlineCount = 1,
  isRealtimeConnected = false,
  onSendEmote,
}) => {
  // Top HUD collapse state (allows folding the step pipeline into a single line)
  const [isTopCollapsed, setIsTopCollapsed] = useState(false);
  // Bottom dock collapse state
  const [isBottomCollapsed, setIsBottomCollapsed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const steps = [
    { num: 1, title: '본인확인', sub: '전자서명 및 용지교부' },
    { num: 2, title: '기표소', sub: '비밀투표 날인' },
    { num: 3, title: '투표함', sub: '투표용지 투입' },
    { num: 4, title: '개표현황', sub: '실시간 집계 및 확인증' },
  ];

  // Dynamic action prompt label based on zone
  const getPromptLabel = () => {
    switch (activeZoneNear) {
      case 'desk':
        if (isClosed) return '🏁 투표 마감 (최종 개표결과 보기)';
        return hasVoted
          ? '📋 이미 투표 완료 (재투표 · 확인증 안내)'
          : currentStep === 1
          ? '본인 확인 서명하기'
          : '교부대 안내 확인';
      case 'booth':
        if (isClosed) return '🏁 투표 마감 (개표 참관 모드)';
        return hasVoted
          ? '📋 이미 투표 완료 (재투표 · 참관 안내)'
          : currentStep === 2
          ? '기표소 입장 및 투표하기'
          : '기표소 살펴보기';
      case 'box':
        if (isClosed) return '🏁 투표 마감 · 4번 전광판에서 결과 확인';
        return hasVoted
          ? '📋 이미 투표 완료 (재투표 · 결과 확인)'
          : currentStep === 3
          ? '투표함에 용지 넣기'
          : '투표함 살펴보기';
      case 'billboard':
        return isClosed ? '📊 최종 개표 결과 & 방명록 열기' : '📊 개표 전광판 & 방명록 열기';
      case 'exit':
        return '🚪 출구로 나가기 (다른 투표소 이동)';
      default:
        return '상호작용';
    }
  };

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Top Header / Progress Timeline */}
      <div className="absolute top-1 left-1.5 right-1.5 sm:top-3 sm:left-8 sm:right-8 flex flex-col items-center pointer-events-auto transition-all">
        {isTopCollapsed ? (
          /* Collapsed State: Single-Line Ultra-Slim Mini Bar */
          <div className="w-full max-w-4xl bg-slate-900/92 border border-slate-700/80 rounded-full shadow-lg px-2.5 py-1 sm:px-3.5 sm:py-1.5 backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-2.5 animate-in fade-in duration-150">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-rose-500/20 border border-rose-500/50 text-rose-400 font-black text-[10px] shrink-0">
                卜
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap shrink-0 ${
                  isClosed
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    : hasVoted
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                    : 'bg-sky-500/20 border-sky-400/40 text-sky-300'
                }`}
              >
                {isClosed
                  ? '🏁 개표참관'
                  : hasVoted
                  ? '✅ 투표 완료 (자유 참관 중)'
                  : `${currentStep}/4 ${steps[currentStep - 1]?.title || ''}`}
              </span>
              <span className="text-[11px] sm:text-xs font-bold text-white truncate min-w-0">
                {pollTheme === 'cinema' ? `🎬 ${pollTitle || '시네마 투표소'}` : pollTitle || '보트버스 VOTEVERSE'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isRealtimeConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span>실시간 {onlineCount}명</span>
              </span>

              {onOpenAvatarChange && (
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    onOpenAvatarChange();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-full bg-slate-800 hover:bg-amber-500/25 border border-slate-600/90 hover:border-amber-400/50 text-[10px] sm:text-[11px] font-bold text-amber-200 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                  title="현재 위치에서 내 아바타 및 닉네임 변경"
                >
                  <span aria-hidden="true">🎭</span>
                  <span className="sm:hidden">아바타</span>
                  <span className="hidden sm:inline">아바타 변경</span>
                </button>
              )}

              {onCopyInviteLink && (
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    onCopyInviteLink();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-full bg-slate-800 hover:bg-sky-500/25 border border-slate-600/90 hover:border-sky-400/50 text-[10px] sm:text-[11px] font-bold text-sky-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                  title="이 투표소 초대 링크 복사"
                >
                  <Link2 className="w-3 h-3 text-sky-400 shrink-0" />
                  <span className="hidden sm:inline">초대 링크</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setIsTopCollapsed(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-600/90 text-[10px] sm:text-[11px] font-bold text-sky-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                title="상단 메뉴 펼치기"
              >
                <ChevronDown className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="sm:hidden">메뉴 펼치기</span>
                <span className="hidden sm:inline">상단 메뉴 펼치기</span>
              </button>
            </div>
          </div>
        ) : (
          /* Expanded State: Compact Top Card + Centered Collapse Capsule Tab Below */
          <>
            <div className="w-full max-w-4xl bg-slate-900/90 border border-slate-700/80 rounded-2xl shadow-xl p-2 sm:p-3 backdrop-blur-md transition-all duration-200">
              {/* Row 1: Single-Line Compact Header ([卜 보트버스] + [제1투표소 · 실시간 N명] + [다른 투표소] + [?]) */}
              <div className="flex items-center justify-between gap-1 sm:gap-2 px-0.5 text-xs flex-nowrap">
                {/* Left Brand and Channel / Live Online Count */}
                <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-nowrap">
                  <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded-md bg-rose-500/20 border border-rose-500/50 text-rose-400 font-black text-[10px] sm:text-[11px] shrink-0">
                    卜
                  </span>
                  <span className="font-extrabold text-white text-[11px] sm:text-sm whitespace-nowrap shrink-0 tracking-tight hidden min-[430px]:inline">
                    <span className="sm:hidden">보트버스</span>
                    <span className="hidden sm:inline">보트버스 VOTEVERSE</span>
                  </span>

                  {/* Mobile Compact Single Pill: Channel/Participation + Live Green Dot + Count */}
                  <span
                    className={`sm:hidden inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap shrink-0 ${
                      isOfficial
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                        : !isUnlimitedMaxVoters(maxVoters) &&
                          totalVoters !== undefined &&
                          totalVoters >= (maxVoters || 100)
                        ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                        : 'bg-slate-800/90 text-emerald-200 border-slate-700'
                    }`}
                  >
                    <span>
                      {isOfficial
                        ? `제${activeChannelIndex}투표소`
                        : isUnlimitedMaxVoters(maxVoters)
                        ? `${totalVoters ?? 0}명`
                        : `${totalVoters ?? 0}/${maxVoters || 100}명`}
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isRealtimeConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className="text-emerald-300">
                      <span className="hidden min-[400px]:inline">실시간 </span>
                      {onlineCount}명
                    </span>
                  </span>

                  {/* Desktop Detailed Badges */}
                  {isOfficial ? (
                    <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/40 whitespace-nowrap shrink-0">
                      <Layers className="w-3 h-3 text-sky-400 shrink-0" />
                      <span>
                        제{activeChannelIndex}투표소 · {channelVotes} / 100명 (누적 {cumulativeVotes}명)
                      </span>
                    </span>
                  ) : (
                    totalVoters !== undefined && (
                      <span
                        className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                          !isUnlimitedMaxVoters(maxVoters) && totalVoters >= (maxVoters || 100)
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/30 font-bold'
                            : 'bg-slate-800 text-emerald-300 border-slate-700'
                        }`}
                      >
                        {isUnlimitedMaxVoters(maxVoters)
                          ? `참여 ${totalVoters}명 (제한 없음)`
                          : `참여 ${totalVoters} / ${maxVoters || 100}명${
                              totalVoters >= (maxVoters || 100) ? ' (정원 마감)' : ''
                            }`}
                      </span>
                    )
                  )}

                  <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 whitespace-nowrap shrink-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isRealtimeConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span>실시간 {onlineCount}명</span>
                  </span>

                  <span className="text-slate-400 hidden lg:inline shrink-0">| 선거인:</span>
                  <span className="text-sky-300 font-semibold hidden lg:inline truncate max-w-[160px]">
                    {nickname}
                  </span>
                </div>

                {/* Right Action Buttons (Compact Single Line) */}
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 flex-nowrap ml-auto">
                  {onOpenAvatarChange && (
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        onOpenAvatarChange();
                      }}
                      className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-800/95 border border-amber-400/45 hover:border-amber-300 hover:bg-amber-500/20 text-amber-200 hover:text-white font-bold transition cursor-pointer text-[10px] sm:text-xs whitespace-nowrap shrink-0"
                      title="현재 위치에서 내 아바타 및 닉네임 변경"
                    >
                      <span aria-hidden="true" className="text-[11px] sm:text-xs leading-none">
                        🎭
                      </span>
                      <span className="sm:hidden">아바타</span>
                      <span className="hidden sm:inline">아바타 변경</span>
                    </button>
                  )}

                  {onCopyInviteLink && (
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        onCopyInviteLink();
                      }}
                      className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-800/95 border border-slate-600/90 hover:border-sky-400/50 hover:bg-sky-500/20 text-sky-200 hover:text-white font-bold transition cursor-pointer text-[10px] sm:text-xs whitespace-nowrap shrink-0"
                      title="현재 투표소 초대 링크 복사"
                    >
                      <Link2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-400 shrink-0" />
                      <span>초대 링크</span>
                    </button>
                  )}

                  {onOpenLobby && (
                    <button
                      type="button"
                      onClick={() => {
                        sounds.playClick();
                        onOpenLobby();
                      }}
                      className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 font-bold hover:bg-sky-500/30 transition cursor-pointer text-[10px] sm:text-xs whitespace-nowrap shrink-0"
                      title="전체 투표소 목록 로비로 이동"
                    >
                      <Vote className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span>다른 투표소</span>
                    </button>
                  )}

                  {hasVoted && (
                    <button
                      type="button"
                      onClick={onOpenCertificate}
                      className="flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold hover:bg-emerald-500/30 transition cursor-pointer text-[10px] sm:text-xs whitespace-nowrap shrink-0"
                      title="디지털 투표확인증 열기"
                    >
                      <FileCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span className="sm:hidden">확인증</span>
                      <span className="hidden sm:inline">투표확인증</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowHelp(!showHelp)}
                    className="p-0.5 sm:p-1 text-slate-400 hover:text-slate-200 transition cursor-pointer rounded-lg hover:bg-slate-800 shrink-0"
                    title="조작법 안내"
                    aria-label="조작법 안내"
                  >
                    <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </button>
                </div>
              </div>

              {/* Active Poll Title Strip (Always readable without truncation on mobile & PC + right-aligned role-separated manage button when expanded) */}
              {pollTitle && (
                <div className="mt-1 sm:mt-1.5 px-2 py-1 sm:px-2.5 sm:py-1 rounded-lg bg-slate-800/75 border border-slate-700/70 flex items-center justify-between gap-2">
                  <div className="flex items-start gap-1.5 min-w-0 flex-1">
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold shrink-0 mt-0.5 ${
                        pollTheme === 'cinema'
                          ? 'text-amber-300'
                          : pollTheme === 'winter'
                          ? 'text-sky-300'
                          : pollTheme === 'photo'
                          ? 'text-emerald-300'
                          : 'text-sky-400'
                      }`}
                    >
                      {pollTheme === 'cinema'
                        ? '🎬 시네마 특별관'
                        : pollTheme === 'winter'
                        ? '⛄ 겨울분위기'
                        : pollTheme === 'photo'
                        ? '📸 포토 투표소'
                        : '현재 안건'}
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-white whitespace-normal break-keep break-words leading-snug">
                      {pollTitle}
                      {isPermanent && !isClosed && (
                        <span className="inline-block ml-1.5 px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[9.5px] sm:text-[10px] font-bold whitespace-nowrap align-middle">
                          ♾️ 상시 운영 (기한 제한 없음)
                        </span>
                      )}
                      {!isPermanent && !isClosed && expiresAt && (
                        <span className="inline-block ml-1.5 px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[9.5px] sm:text-[10px] font-semibold whitespace-nowrap align-middle">
                          🕒 {formatScheduledDeadlineKorean(expiresAt)}
                        </span>
                      )}
                      {normalizeResultVisibility(resultVisibility) === 'after_close' && !isClosed && (
                        <span className="inline-block ml-1.5 px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[9.5px] sm:text-[10px] font-extrabold whitespace-nowrap align-middle">
                          🔒 마감 후 공개
                        </span>
                      )}
                      {hasVoted && !isClosed && (
                        <span className="inline-block ml-1.5 px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[9.5px] sm:text-[10px] font-extrabold whitespace-nowrap align-middle">
                          ✅ 투표 완료 (자유 참관 중)
                        </span>
                      )}
                    </span>
                  </div>

                  {isOfficial ? (
                    isMasterAdmin && onOpenOperatorManage ? (
                      <button
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          onOpenOperatorManage();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 text-[10px] sm:text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
                        title="공식 투표소 통합 수정 및 후보 사진 교체"
                      >
                        <span>👑 공식 수정</span>
                      </button>
                    ) : null
                  ) : (
                    showOperatorManage &&
                    onOpenOperatorManage && (
                      <button
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          onOpenOperatorManage();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-slate-900/90 hover:bg-slate-700 border border-slate-600/90 hover:border-amber-400/60 text-slate-200 hover:text-amber-200 text-[10px] sm:text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                        title="관리 비밀번호 인증 후 포스터·후보 수정 및 투표소 관리"
                      >
                        <Settings className="w-3 h-3 text-amber-300 shrink-0" />
                        <span>⚙️ 운영자 관리</span>
                      </button>
                    )
                  )}
                </div>
              )}

              {/* Closed / Observer Mode Summary Banner */}
              {isClosed && (
                <div className="mt-1 sm:mt-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-gradient-to-r from-rose-950/90 via-slate-900/95 to-emerald-950/80 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 text-[10px] font-extrabold whitespace-nowrap shrink-0">
                        🏁 투표 마감 · 개표 참관 모드
                      </span>
                      {expiresAt && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-rose-500/40 text-rose-300 text-[10px] font-bold whitespace-nowrap shrink-0">
                          🕒 {formatClosedDateTimeKorean(expiresAt)}
                        </span>
                      )}
                    </div>
                    <span className="text-emerald-300 font-bold text-[11px] sm:text-xs whitespace-normal break-keep break-words leading-snug">
                      {winnerSummaryText || '개표 완료'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      onOpenResults();
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition cursor-pointer whitespace-nowrap shrink-0 self-end sm:self-auto"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>최종 개표결과 보기</span>
                  </button>
                </div>
              )}

              {/* 4-Step Process Pipeline */}
              <div className="grid grid-cols-4 gap-1 sm:gap-2 text-center mt-1.5 pt-1.5 sm:mt-2 sm:pt-2 border-t border-slate-800/80 animate-in fade-in duration-150">
                {steps.map((s) => {
                  const isPast = hasVoted ? s.num < 4 : s.num < currentStep;
                  const isCurrent = hasVoted ? s.num === 4 : s.num === currentStep;
                  const isResultsTab = s.num === 4;

                  const cardClasses = `p-1 sm:p-1.5 rounded-lg sm:rounded-xl border transition-all ${
                    isCurrent
                      ? hasVoted
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 ring-1 ring-emerald-400/35 shadow-sm'
                        : 'bg-sky-500/15 border-sky-400 text-sky-200 ring-1 ring-sky-400/30 shadow-sm'
                      : isPast
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-800/40 border-slate-700/60 text-slate-400'
                  } ${
                    isResultsTab
                      ? 'cursor-pointer hover:bg-sky-500/25 hover:border-sky-300 active:scale-95'
                      : ''
                  }`;

                  const innerContent = (
                    <>
                      <div className="flex items-center justify-center gap-0.5 sm:gap-1.5">
                        <span
                          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full flex items-center justify-center text-[9px] sm:text-[10px] font-bold shrink-0 ${
                            isCurrent
                              ? hasVoted
                                ? 'bg-emerald-500 text-white'
                                : 'bg-sky-500 text-white'
                              : isPast
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-700 text-slate-300'
                          }`}
                        >
                          {isPast ? '✓' : s.num}
                        </span>
                        <span className="text-[10px] sm:text-xs font-bold text-white whitespace-nowrap">
                          {isResultsTab && hasVoted && !isClosed ? '투표완료' : s.title}
                        </span>
                      </div>
                      <p className="text-[9px] sm:text-[10px] text-slate-400 hidden sm:block truncate mt-0.5">
                        {isResultsTab
                          ? hasVoted && !isClosed
                            ? '투표 완료 (자유 참관 중)'
                            : '터치하여 전광판 열기'
                          : hasVoted && !isClosed
                          ? '참여 완료'
                          : s.sub}
                      </p>
                    </>
                  );

                  if (isResultsTab) {
                    return (
                      <button
                        key={s.num}
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          onOpenResults();
                        }}
                        className={cardClasses}
                        title="개표 전광판 및 방명록 열기"
                      >
                        {innerContent}
                      </button>
                    );
                  }

                  return (
                    <div key={s.num} className={cardClasses}>
                      {innerContent}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Capsule Collapse Tab + Discreet Expanded HUD Corner Master Operator Lock Switch */}
            <div className="w-full max-w-4xl relative flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setIsTopCollapsed(true);
                }}
                className="flex items-center gap-1 px-3 py-0.5 sm:py-1 rounded-b-xl bg-slate-900/90 border-b border-x border-slate-700/80 text-[10px] sm:text-[11px] font-semibold text-slate-300 hover:text-white backdrop-blur-sm transition cursor-pointer shadow-md"
              >
                <ChevronUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400" />
                <span>상단 메뉴 접기</span>
              </button>

              {onToggleMasterAdmin && (
                <div className="absolute right-2 sm:right-3 top-0">
                  {isMasterAdmin ? (
                    <button
                      type="button"
                      onClick={onToggleMasterAdmin}
                      title="클릭하여 마스터 운영자 모드 즉시 잠금(OFF)"
                      className="flex items-center gap-0.5 px-2 py-0.5 rounded-b-lg bg-amber-950/90 hover:bg-amber-900 border-b border-x border-amber-400/60 text-amber-200 text-[9.5px] sm:text-[10px] font-extrabold backdrop-blur-sm transition cursor-pointer shadow-sm whitespace-nowrap"
                    >
                      <span>👑 운영자 ON (잠금)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onToggleMasterAdmin}
                      title="마스터 운영자 모드"
                      aria-label="마스터 운영자 모드"
                      className="flex items-center justify-center px-1.5 py-0.5 rounded-b-lg bg-slate-900/70 hover:bg-slate-800 border-b border-x border-slate-700/60 text-[10px] leading-none text-slate-500 hover:text-slate-200 opacity-70 hover:opacity-100 backdrop-blur-sm transition cursor-pointer"
                    >
                      🔒
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom-Center Zone Action Trigger Prompt (positioned cleanly above joystick & bottom dock) */}
      {activeZoneNear && (
        <div className="absolute bottom-36 sm:bottom-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-max max-w-[92vw]">
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              onInteract();
            }}
            className={`flex items-center gap-2.5 px-5 py-3 sm:px-6 sm:py-3.5 rounded-2xl text-white font-bold text-xs sm:text-base shadow-2xl border-2 border-white/25 active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
              activeZoneNear === 'exit' ||
              activeZoneNear === 'billboard' ||
              (hasVoted && !isClosed)
                ? 'bg-gradient-to-r from-emerald-500 via-teal-600 to-sky-600 hover:from-emerald-400 hover:to-sky-500 shadow-emerald-500/35'
                : 'bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 shadow-blue-500/40'
            }`}
          >
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-300 shrink-0" />
            <span>{getPromptLabel()}</span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-white/20 text-xs font-mono">
              Space 키
            </span>
          </button>
        </div>
      )}

      {/* Help Modal Popup */}
      {showHelp && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm pointer-events-auto">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 text-slate-100 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
              <Keyboard className="w-5 h-5 text-sky-400" />
              <span>투표소 이용 및 조작 방법</span>
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-300 mb-5 leading-relaxed">
              <li className="flex gap-2">
                <strong className="text-sky-300 shrink-0">이동:</strong>
                <span>PC 키보드 <strong>W, A, S, D</strong> 또는 <strong>방향키</strong> / 모바일 좌측 하단 가상 조이스틱 (현재 바라보는 화면 방향 기준 이동)</span>
              </li>
              <li className="flex gap-2">
                <strong className="text-sky-300 shrink-0">360° 시점:</strong>
                <span>PC <strong>마우스 좌클릭 드래그</strong>(회전)·<strong>우클릭/Shift 드래그</strong>(패닝)·<strong>휠/+/-</strong>(줌)·<strong>Q/E</strong>(회전)·<strong>R</strong>(기본 시점) / 모바일 <strong>한 손가락 드래그</strong>·<strong>두 손가락 핀치 줌/패닝</strong> 및 우측 퀵 시점 버튼</span>
              </li>
              <li className="flex gap-2">
                <strong className="text-sky-300 shrink-0">상호작용:</strong>
                <span>구역 근처에서 <strong>Spacebar</strong> 또는 화면 중앙의 상호작용 버튼 클릭</span>
              </li>
              <li className="flex gap-2">
                <strong className="text-sky-300 shrink-0">투표 순서:</strong>
                <span>① 본인확인 서명 ➔ ② 기표소 모의투표 ➔ ③ 투표함 투입 ➔ ④ 개표 현황판 확인</span>
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs transition cursor-pointer"
            >
              닫기
            </button>
          </div>
        </div>
      )}

      {/* Unified Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-full max-w-xl px-4 pointer-events-auto transition-transform duration-300">
        <div className="flex flex-col items-center">
          {/* Collapse / Expand Toggle Button for Bottom Dock */}
          <button
            type="button"
            onClick={() => setIsBottomCollapsed(!isBottomCollapsed)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-t-xl bg-slate-900/90 border-t border-x border-slate-700/80 text-[11px] font-semibold text-slate-300 hover:text-white backdrop-blur-sm transition cursor-pointer shadow-md"
          >
            {isBottomCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>컨트롤 바 펼치기</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>컨트롤 바 접기</span>
              </>
            )}
          </button>

          {/* Main Bottom Dock */}
          {!isBottomCollapsed && (
            <div className="w-full flex items-center justify-between gap-3 bg-slate-900/85 border border-slate-700/80 rounded-2xl p-3 shadow-2xl backdrop-blur-md">
              {/* Desktop keyboard hint */}
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400">
                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-300">
                  WASD
                </span>
                <span>이동</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-300 ml-0.5">
                  드래그·Q/E
                </span>
                <span>시점</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-300 ml-0.5">
                  Space
                </span>
                <span>상호작용</span>
              </div>

              {/* Mobile text */}
              <div className="sm:hidden text-[11px] text-slate-400">
                <span>조이스틱 이동 · 화면 드래그 시점</span>
              </div>

              {/* Right dock controls */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                {/* Audio Toggle */}
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`p-2 rounded-xl border transition cursor-pointer ${
                    isMuted
                      ? 'bg-slate-800 border-slate-700 text-slate-500'
                      : 'bg-sky-500/20 border-sky-400/40 text-sky-400'
                  }`}
                  title={isMuted ? '음소거 해제' : '음소거'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                {/* Reset / Re-vote button */}
                {!isClosed && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                    title="현재 투표소 재투표하기"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>재투표하기</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom-Right Neutral Multiplayer Emote Buttons (Zero political/numeric gesture neutrality) */}
      {onSendEmote && (
        <div className="absolute bottom-24 right-2.5 lg:bottom-4 lg:right-4 z-20 pointer-events-auto">
          <div className="grid grid-cols-2 gap-1.5 bg-slate-900/90 border border-slate-700/80 rounded-2xl p-1.5 shadow-xl">
            {NEUTRAL_EMOTES.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onSendEmote(item.emoji, item.label, item.id);
                }}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-slate-800/90 hover:bg-sky-600/30 border border-slate-700 hover:border-sky-400/50 text-slate-100 text-[10px] sm:text-[11px] font-bold transition active:scale-95 cursor-pointer whitespace-nowrap"
                title={`아바타 감정표현: ${item.label}`}
              >
                <span>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
