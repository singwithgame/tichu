// 오프라인 로컬 저장소 관리: 진행 중인 매치 자동 저장, 좌석별 난이도, 게임 설정, 로컬 전적 통계

import {
  analyzePlayerPlaystyle,
  createEmptyBehaviorStats,
  mergeBehaviorStats,
  normalizeBehaviorStats,
} from '../engine/playstyleAnalysis';
import type {
  GameState,
  LocalStats,
  PlayStyleSetting,
  SeatDifficulties,
  SeatPlayStyleSettings,
} from '../engine/types';

const KEYS = {
  SAVED_GAME: 'solo-tichu:saved-game:v1',
  STATS: 'solo-tichu:stats:v1',
  PREFS: 'solo-tichu:prefs:v1',
} as const;

/** AI 플레이 후 다음 차례로 넘어가기 전 대기 시간 선택지(ms) */
export type AiDelayOption = 700 | 1300 | 2000 | 2800;

export const AI_DELAY_OPTIONS: ReadonlyArray<{ value: AiDelayOption; label: string; sec: string }> = [
  { value: 700, label: '빠름', sec: '0.7초' },
  { value: 1300, label: '보통', sec: '1.3초' },
  { value: 2000, label: '느림', sec: '2.0초' },
  { value: 2800, label: '아주 느림', sec: '2.8초' },
] as const;

/** 카드 덱 일러스트 테마 (기본: 모던 미니멀, 추가: 클래식 일러스트) */
export type CardTheme = 'minimal' | 'classic';

export const CARD_THEME_OPTIONS: ReadonlyArray<{
  value: CardTheme;
  label: string;
  desc: string;
}> = [
  { value: 'minimal', label: '모던 미니멀', desc: '기본 테마' },
  { value: 'classic', label: '클래식 일러스트', desc: '추가 테마' },
] as const;

/** 카드 테마별 정적 이미지 디렉터리 경로 반환 */
export function getCardAssetDir(theme: CardTheme): string {
  return theme === 'classic' ? 'cards' : 'cards-minimal';
}

export interface UserPreferences {
  soundEnabled: boolean;
  /** AI 행동 간 대기 시간(ms) */
  aiDelayMs: AiDelayOption;
  /** 진행 중 테이블 바닥 트릭 점수 표시 여부 */
  showTrickPoints: boolean;
  /** 선택된 카드 덱 일러스트 테마 */
  cardTheme: CardTheme;
  defaultDifficulties: SeatDifficulties;
  /** 좌석별 기본 AI 성향 설정 ('random' 포함) */
  defaultPlayStyles: SeatPlayStyleSettings;
}

export const DEFAULT_DIFFICULTIES: SeatDifficulties = {
  1: 'normal',
  2: 'normal',
  3: 'normal',
};

export const DEFAULT_PLAY_STYLES: SeatPlayStyleSettings = {
  1: 'balanced',
  2: 'balanced',
  3: 'balanced',
};

export const DEFAULT_PREFS: UserPreferences = {
  soundEnabled: true,
  aiDelayMs: 1300,
  showTrickPoints: false,
  cardTheme: 'minimal',
  defaultDifficulties: { ...DEFAULT_DIFFICULTIES },
  defaultPlayStyles: { ...DEFAULT_PLAY_STYLES },
};

export const EMPTY_STATS: LocalStats = {
  matchesPlayed: 0,
  matchesWon: 0,
  matchesLost: 0,
  highestScore: 0,
  roundsPlayed: 0,
  finishRankCounts: { 1: 0, 2: 0, 3: 0, 4: 0 },
  oneTwosAchieved: 0,
  oneTwosConceded: 0,
  smallTichuAttempted: 0,
  smallTichuSucceeded: 0,
  grandTichuAttempted: 0,
  grandTichuSucceeded: 0,
  behavior: createEmptyBehaviorStats(),
};

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 프라이빗 모드 또는 저장 공간 초과 시 무시
  }
}

function safeRemoveItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 무시
  }
}

function normalizeAiDelay(val: unknown): AiDelayOption {
  if (val === 700 || val === 1300 || val === 2000 || val === 2800) {
    return val;
  }
  return DEFAULT_PREFS.aiDelayMs;
}

function normalizeCardTheme(val: unknown): CardTheme {
  if (val === 'minimal' || val === 'classic') {
    return val;
  }
  return DEFAULT_PREFS.cardTheme;
}

function normalizePlayStyleSetting(val: unknown): PlayStyleSetting {
  if (val === 'aggressive' || val === 'balanced' || val === 'defensive' || val === 'random') {
    return val;
  }
  return 'balanced';
}

/** 진행 중인 매치 상태 저장 */
export function saveGameState(state: GameState): void {
  safeSetItem(KEYS.SAVED_GAME, JSON.stringify(state));
}

/** 저장된 진행 중 매치 불러오기 */
export function loadSavedGameState(): GameState | null {
  const raw = safeGetItem(KEYS.SAVED_GAME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (parsed && parsed.version === 1 && parsed.hands && parsed.scores) {
      // 이전 저장 데이터 호환: bombsUsedThisRound / playStyles 누락 시 안전 초기화
      return {
        ...parsed,
        bombsUsedThisRound: parsed.bombsUsedThisRound ?? { our: 0, opp: 0 },
        playStyles: parsed.playStyles ?? { 1: 'balanced', 2: 'balanced', 3: 'balanced' },
        currentRoundBehavior: normalizeBehaviorStats(parsed.currentRoundBehavior),
        behaviorRecordedRounds: parsed.behaviorRecordedRounds ?? parsed.roundHistory?.length ?? 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** 저장된 진행 중 매치 삭제 */
export function clearSavedGameState(): void {
  safeRemoveItem(KEYS.SAVED_GAME);
}

/** 사용자 설정(효과음, AI 대기 시간, 트릭 점수 표시, 기본 좌석 난이도) 불러오기 */
export function loadPreferences(): UserPreferences {
  const raw = safeGetItem(KEYS.PREFS);
  if (!raw) {
    return {
      ...DEFAULT_PREFS,
      defaultDifficulties: { ...DEFAULT_DIFFICULTIES },
      defaultPlayStyles: { ...DEFAULT_PLAY_STYLES },
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      soundEnabled: parsed.soundEnabled ?? DEFAULT_PREFS.soundEnabled,
      aiDelayMs: normalizeAiDelay(parsed.aiDelayMs),
      showTrickPoints: parsed.showTrickPoints ?? DEFAULT_PREFS.showTrickPoints,
      cardTheme: normalizeCardTheme(parsed.cardTheme),
      defaultDifficulties: {
        1: parsed.defaultDifficulties?.[1] ?? 'normal',
        2: parsed.defaultDifficulties?.[2] ?? 'normal',
        3: parsed.defaultDifficulties?.[3] ?? 'normal',
      },
      defaultPlayStyles: {
        1: normalizePlayStyleSetting(parsed.defaultPlayStyles?.[1]),
        2: normalizePlayStyleSetting(parsed.defaultPlayStyles?.[2]),
        3: normalizePlayStyleSetting(parsed.defaultPlayStyles?.[3]),
      },
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      defaultDifficulties: { ...DEFAULT_DIFFICULTIES },
      defaultPlayStyles: { ...DEFAULT_PLAY_STYLES },
    };
  }
}

/** 사용자 설정 저장 */
export function savePreferences(prefs: UserPreferences): void {
  safeSetItem(KEYS.PREFS, JSON.stringify(prefs));
}

/** 로컬 전적 통계 불러오기 */
export function loadStats(): LocalStats {
  const raw = safeGetItem(KEYS.STATS);
  if (!raw) {
    return {
      ...EMPTY_STATS,
      finishRankCounts: { ...EMPTY_STATS.finishRankCounts },
      behavior: createEmptyBehaviorStats(),
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocalStats>;
    return {
      ...EMPTY_STATS,
      ...parsed,
      finishRankCounts: {
        ...EMPTY_STATS.finishRankCounts,
        ...(parsed.finishRankCounts ?? {}),
      },
      behavior: normalizeBehaviorStats(parsed.behavior),
    };
  } catch {
    return {
      ...EMPTY_STATS,
      finishRankCounts: { ...EMPTY_STATS.finishRankCounts },
      behavior: createEmptyBehaviorStats(),
    };
  }
}

/** 로컬 전적 통계 저장 */
export function saveStats(stats: LocalStats): void {
  safeSetItem(KEYS.STATS, JSON.stringify(stats));
}

/** 로컬 전적 초기화 */
export function resetStats(): LocalStats {
  const fresh: LocalStats = {
    ...EMPTY_STATS,
    finishRankCounts: { ...EMPTY_STATS.finishRankCounts },
    behavior: createEmptyBehaviorStats(),
  };
  saveStats(fresh);
  return fresh;
}

/** 카카오톡 등 메신저에 바로 붙여넣기 좋은 간결한 게임 통계 텍스트 생성 */
export function formatStatsForShare(stats: LocalStats): string {
  const winRate =
    stats.matchesPlayed > 0
      ? `승률 ${Math.round((stats.matchesWon / stats.matchesPlayed) * 100)}%`
      : '기록 없음';

  const ranks = stats.finishRankCounts ?? { 1: 0, 2: 0, 3: 0, 4: 0 };
  const totalRanked = ranks[1] + ranks[2] + ranks[3] + ranks[4];
  const unrankedOneTwoLoss = Math.max(0, stats.roundsPlayed - totalRanked);

  const fmtRank = (r: 1 | 2 | 3 | 4) => {
    const cnt = ranks[r];
    const pct = totalRanked > 0 ? `${Math.round((cnt / totalRanked) * 100)}%` : '-';
    return `${r}등 ${pct} (${cnt}회)`;
  };

  const fmtTichu = (ok: number, total: number) =>
    total > 0 ? `${Math.round((ok / total) * 100)}% (${ok}/${total})` : '-';

  const roundHeader =
    unrankedOneTwoLoss > 0
      ? `📊 라운드 등수 (총 ${stats.roundsPlayed}라운드 · 원투 패배 ${unrankedOneTwoLoss}회 제외)`
      : `📊 라운드 등수 (총 ${stats.roundsPlayed}라운드)`;

  const lines = [
    '🃏 Tichu 게임 통계',
    '━━━━━━━━━━━━━━',
    `🏆 매치: ${stats.matchesWon}승 ${stats.matchesLost}패 (${winRate})`,
    roundHeader,
    `   ${fmtRank(1)} · ${fmtRank(2)}`,
    `   ${fmtRank(3)} · ${fmtRank(4)}`,
    `🔥 스몰 티츄: ${fmtTichu(stats.smallTichuSucceeded, stats.smallTichuAttempted)} | 라지 티츄: ${fmtTichu(stats.grandTichuSucceeded, stats.grandTichuAttempted)}`,
    `✨ 원투: 달성 ${stats.oneTwosAchieved}회 · 당함 ${stats.oneTwosConceded}회`,
  ];

  const playstyle = analyzePlayerPlaystyle(stats.behavior);
  if (playstyle.ready) {
    lines.push(
      `🎯 내 성향: ${playstyle.styleLabel} · ${playstyle.archetype} (공격 지수 ${playstyle.styleIndex})`,
    );
  }

  return lines.join('\n');
}

/**
 * 새로 완료된 라운드들의 사용자 행동 데이터를 로컬 통계에 즉시 누적 반영합니다.
 * 매치가 끝나기 전에도 라운드마다 안전하게 1회씩만 기록됩니다.
 */
export function recordCompletedRoundsBehavior(state: GameState): {
  stats: LocalStats;
  recordedRounds: number;
} {
  const current = loadStats();
  const alreadyRecorded = state.behaviorRecordedRounds ?? 0;
  const totalRounds = state.roundHistory.length;
  if (totalRounds <= alreadyRecorded) {
    return { stats: current, recordedRounds: alreadyRecorded };
  }

  let mergedBehavior = normalizeBehaviorStats(current.behavior);
  let hasDelta = false;
  for (let i = alreadyRecorded; i < totalRounds; i++) {
    const roundBehavior = state.roundHistory[i]?.playerBehavior;
    if (roundBehavior && roundBehavior.roundsTracked > 0) {
      mergedBehavior = mergeBehaviorStats(mergedBehavior, roundBehavior);
      hasDelta = true;
    }
  }

  if (!hasDelta) {
    return { stats: current, recordedRounds: totalRounds };
  }

  const next: LocalStats = {
    ...current,
    finishRankCounts: { ...current.finishRankCounts },
    behavior: mergedBehavior,
  };
  saveStats(next);
  return { stats: next, recordedRounds: totalRounds };
}

/** 완료된 1000점 매치 결과를 로컬 통계에 반영 */
export function recordMatchIntoStats(state: GameState): LocalStats {
  const { stats: current, recordedRounds } = recordCompletedRoundsBehavior(state);
  if (state.phase !== 'match_over' || !state.matchWinner) return current;

  const next: LocalStats = {
    ...current,
    finishRankCounts: { ...current.finishRankCounts },
    behavior: normalizeBehaviorStats(current.behavior),
  };
  // 이미 recordCompletedRoundsBehavior에서 미반영 라운드 행동이 반영되었음 (recordedRounds 기준)
  void recordedRounds;
  next.matchesPlayed += 1;
  if (state.matchWinner === 'our') {
    next.matchesWon += 1;
  } else {
    next.matchesLost += 1;
  }
  next.highestScore = Math.max(next.highestScore, state.scores.our);

  for (const round of state.roundHistory) {
    next.roundsPlayed += 1;
    // 나의 라운드별 완주 등수(1~4등) 집계 (상대 원투 패배로 미완주 시에는 집계 제외)
    const myRankIdx = round.finishOrder?.indexOf(0) ?? -1;
    if (myRankIdx === 0) next.finishRankCounts[1] += 1;
    else if (myRankIdx === 1) next.finishRankCounts[2] += 1;
    else if (myRankIdx === 2) next.finishRankCounts[3] += 1;
    else if (myRankIdx === 3) next.finishRankCounts[4] += 1;

    if (round.oneTwoTeam === 'our') {
      next.oneTwosAchieved += 1;
    } else if (round.oneTwoTeam === 'opp') {
      next.oneTwosConceded += 1;
    }
    // 사용자 본인(seat 0)의 스몰/라지 티츄 성공률 집계
    for (const adj of round.tichuAdjustments) {
      if (adj.seat !== 0) continue;
      if (adj.call === 'small') {
        next.smallTichuAttempted += 1;
        if (adj.success) next.smallTichuSucceeded += 1;
      } else if (adj.call === 'grand') {
        next.grandTichuAttempted += 1;
        if (adj.success) next.grandTichuSucceeded += 1;
      }
    }
  }

  saveStats(next);
  return next;
}
