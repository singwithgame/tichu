// 오프라인 로컬 저장소 관리: 진행 중인 매치 자동 저장, 좌석별 난이도, 게임 설정, 로컬 전적 통계

import type { GameState, LocalStats, SeatDifficulties } from '../engine/types';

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

export interface UserPreferences {
  soundEnabled: boolean;
  /** AI 행동 간 대기 시간(ms) */
  aiDelayMs: AiDelayOption;
  /** 진행 중 테이블 바닥 트릭 점수 표시 여부 */
  showTrickPoints: boolean;
  defaultDifficulties: SeatDifficulties;
}

export const DEFAULT_DIFFICULTIES: SeatDifficulties = {
  1: 'normal',
  2: 'normal',
  3: 'normal',
};

export const DEFAULT_PREFS: UserPreferences = {
  soundEnabled: true,
  aiDelayMs: 1300,
  showTrickPoints: false,
  defaultDifficulties: { ...DEFAULT_DIFFICULTIES },
};

export const EMPTY_STATS: LocalStats = {
  matchesPlayed: 0,
  matchesWon: 0,
  matchesLost: 0,
  highestScore: 0,
  roundsPlayed: 0,
  oneTwosAchieved: 0,
  oneTwosConceded: 0,
  smallTichuAttempted: 0,
  smallTichuSucceeded: 0,
  grandTichuAttempted: 0,
  grandTichuSucceeded: 0,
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
      // 이전 저장 데이터 호환: bombsUsedThisRound 누락 시 안전 초기화
      return {
        ...parsed,
        bombsUsedThisRound: parsed.bombsUsedThisRound ?? { our: 0, opp: 0 },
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
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      soundEnabled: parsed.soundEnabled ?? DEFAULT_PREFS.soundEnabled,
      aiDelayMs: normalizeAiDelay(parsed.aiDelayMs),
      showTrickPoints: parsed.showTrickPoints ?? DEFAULT_PREFS.showTrickPoints,
      defaultDifficulties: {
        1: parsed.defaultDifficulties?.[1] ?? 'normal',
        2: parsed.defaultDifficulties?.[2] ?? 'normal',
        3: parsed.defaultDifficulties?.[3] ?? 'normal',
      },
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      defaultDifficulties: { ...DEFAULT_DIFFICULTIES },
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
  if (!raw) return { ...EMPTY_STATS };
  try {
    const parsed = JSON.parse(raw) as Partial<LocalStats>;
    return { ...EMPTY_STATS, ...parsed };
  } catch {
    return { ...EMPTY_STATS };
  }
}

/** 로컬 전적 통계 저장 */
export function saveStats(stats: LocalStats): void {
  safeSetItem(KEYS.STATS, JSON.stringify(stats));
}

/** 로컬 전적 초기화 */
export function resetStats(): LocalStats {
  const fresh = { ...EMPTY_STATS };
  saveStats(fresh);
  return fresh;
}

/** 완료된 1000점 매치 결과를 로컬 통계에 반영 */
export function recordMatchIntoStats(state: GameState): LocalStats {
  const current = loadStats();
  if (state.phase !== 'match_over' || !state.matchWinner) return current;

  const next: LocalStats = { ...current };
  next.matchesPlayed += 1;
  if (state.matchWinner === 'our') {
    next.matchesWon += 1;
  } else {
    next.matchesLost += 1;
  }
  next.highestScore = Math.max(next.highestScore, state.scores.our);

  for (const round of state.roundHistory) {
    next.roundsPlayed += 1;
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
