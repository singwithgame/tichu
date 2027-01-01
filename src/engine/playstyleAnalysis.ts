// 사용자(좌석 0) 누적 행동 데이터를 기반으로 플레이 성향(공격적·균형·수비적)을 분석하는 순수 모듈

import type { PlayStyle, PlayerBehaviorStats } from './types';

/** 성향 분석 결과가 열리는 최소 누적 라운드 수 */
export const MIN_ROUNDS_FOR_ANALYSIS = 10;

export const EMPTY_BEHAVIOR_STATS: PlayerBehaviorStats = {
  roundsTracked: 0,
  tichuCalls: 0,
  grandTichuCalls: 0,
  tichuSuccesses: 0,
  leadPlays: 0,
  multiCardLeads: 0,
  oppFollowOpportunities: 0,
  oppFollowPlays: 0,
  exchangesCount: 0,
  partnerGoodExchanges: 0,
  partnerFollowOpportunities: 0,
  partnerYields: 0,
  dogPlays: 0,
  bombsPlayed: 0,
  interruptBombs: 0,
  clutchDefenseOpportunities: 0,
  clutchDefensePlays: 0,
};

export function createEmptyBehaviorStats(): PlayerBehaviorStats {
  return { ...EMPTY_BEHAVIOR_STATS };
}

/** 부분 저장 객체(이전 버전 호환)를 완전한 PlayerBehaviorStats로 정규화 */
export function normalizeBehaviorStats(
  raw?: Partial<PlayerBehaviorStats> | null,
): PlayerBehaviorStats {
  if (!raw) return createEmptyBehaviorStats();
  return {
    roundsTracked: raw.roundsTracked ?? 0,
    tichuCalls: raw.tichuCalls ?? 0,
    grandTichuCalls: raw.grandTichuCalls ?? 0,
    tichuSuccesses: raw.tichuSuccesses ?? 0,
    leadPlays: raw.leadPlays ?? 0,
    multiCardLeads: raw.multiCardLeads ?? 0,
    oppFollowOpportunities: raw.oppFollowOpportunities ?? 0,
    oppFollowPlays: raw.oppFollowPlays ?? 0,
    exchangesCount: raw.exchangesCount ?? 0,
    partnerGoodExchanges: raw.partnerGoodExchanges ?? 0,
    partnerFollowOpportunities: raw.partnerFollowOpportunities ?? 0,
    partnerYields: raw.partnerYields ?? 0,
    dogPlays: raw.dogPlays ?? 0,
    bombsPlayed: raw.bombsPlayed ?? 0,
    interruptBombs: raw.interruptBombs ?? 0,
    clutchDefenseOpportunities: raw.clutchDefenseOpportunities ?? 0,
    clutchDefensePlays: raw.clutchDefensePlays ?? 0,
  };
}

/** 두 행동 통계를 합산 (라운드 완료 시 누적 반영용) */
export function mergeBehaviorStats(
  base: PlayerBehaviorStats,
  delta: PlayerBehaviorStats,
): PlayerBehaviorStats {
  return {
    roundsTracked: base.roundsTracked + delta.roundsTracked,
    tichuCalls: base.tichuCalls + delta.tichuCalls,
    grandTichuCalls: base.grandTichuCalls + delta.grandTichuCalls,
    tichuSuccesses: base.tichuSuccesses + delta.tichuSuccesses,
    leadPlays: base.leadPlays + delta.leadPlays,
    multiCardLeads: base.multiCardLeads + delta.multiCardLeads,
    oppFollowOpportunities: base.oppFollowOpportunities + delta.oppFollowOpportunities,
    oppFollowPlays: base.oppFollowPlays + delta.oppFollowPlays,
    exchangesCount: base.exchangesCount + delta.exchangesCount,
    partnerGoodExchanges: base.partnerGoodExchanges + delta.partnerGoodExchanges,
    partnerFollowOpportunities:
      base.partnerFollowOpportunities + delta.partnerFollowOpportunities,
    partnerYields: base.partnerYields + delta.partnerYields,
    dogPlays: base.dogPlays + delta.dogPlays,
    bombsPlayed: base.bombsPlayed + delta.bombsPlayed,
    interruptBombs: base.interruptBombs + delta.interruptBombs,
    clutchDefenseOpportunities:
      base.clutchDefenseOpportunities + delta.clutchDefenseOpportunities,
    clutchDefensePlays: base.clutchDefensePlays + delta.clutchDefensePlays,
  };
}

export interface PlaystyleAxisMetric {
  key: 'tichu' | 'tempo' | 'support' | 'clutch';
  label: string;
  /** 0~100 정규화 점수 (바 길이 표시용) */
  score: number;
  /** 사용자에게 보여줄 실제 수치 요약 */
  detail: string;
  /** 데이터 존재 여부 */
  hasData: boolean;
}

export interface PlaystyleAnalysis {
  /** 최소 라운드 충족 여부 */
  ready: boolean;
  roundsTracked: number;
  minRounds: number;
  /** 판정된 주 성향 (공격적 / 균형 / 수비적) */
  style: PlayStyle;
  styleLabel: string;
  /** 0(극수비) ~ 50(균형) ~ 100(극공격) 스펙트럼 지수 */
  styleIndex: number;
  /** 세부 성향 별칭 (예: 과감한 승부사, 든든한 파트너 서포터) */
  archetype: string;
  /** 한 줄 해석 문구 */
  summary: string;
  /** 4개 핵심 행동 지표 */
  axes: PlaystyleAxisMetric[];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundPct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 100);
}

const STYLE_LABELS: Record<PlayStyle, string> = {
  aggressive: '공격적',
  balanced: '균형',
  defensive: '수비적',
};

/**
 * 누적된 사용자(좌석 0) 행동 데이터를 분석하여 공격적·균형·수비적 성향과 세부 지표를 산출합니다.
 * 기준값은 v1.2.3 AI 벤치마크(5,600매치)의 성향별 실측 분포를 중심으로 보정되었습니다.
 */
export function analyzePlayerPlaystyle(
  rawBehavior?: Partial<PlayerBehaviorStats> | null,
): PlaystyleAnalysis {
  const b = normalizeBehaviorStats(rawBehavior);

  if (b.roundsTracked < MIN_ROUNDS_FOR_ANALYSIS) {
    return {
      ready: false,
      roundsTracked: b.roundsTracked,
      minRounds: MIN_ROUNDS_FOR_ANALYSIS,
      style: 'balanced',
      styleLabel: '분석 대기',
      styleIndex: 50,
      archetype: '데이터 수집 중',
      summary:
        b.roundsTracked === 0
          ? '게임을 플레이하면 티츄 선언·선공·교환·양보 패턴을 바탕으로 나의 성향을 분석해 드립니다.'
          : `${MIN_ROUNDS_FOR_ANALYSIS - b.roundsTracked}라운드 더 플레이하면 나의 플레이 성향과 세부 지표가 열립니다.`,
      axes: [],
    };
  }

  // 1) 티츄 적극성 (라지 티츄는 가중치 1.5배 반영, 균형 기준 ~11% -> 50점)
  const weightedTichuRate = (b.tichuCalls + b.grandTichuCalls * 0.5) / b.roundsTracked;
  const rawTichuPct = roundPct(b.tichuCalls, b.roundsTracked);
  const tichuScore = clamp(Math.round(50 + ((weightedTichuRate - 0.11) / 0.14) * 38), 8, 96);
  const tichuDetail =
    b.tichuCalls > 0
      ? `선언 ${rawTichuPct}% · 성공 ${roundPct(b.tichuSuccesses, b.tichuCalls)}%`
      : `선언 0% (${b.roundsTracked}R)`;

  // 2) 트릭 주도권 (상대 트릭 응수율 기준 78% + 다장 선공률 기준 45%)
  const hasOppFollow = b.oppFollowOpportunities > 0;
  const hasLeads = b.leadPlays > 0;
  const oppFollowRate = hasOppFollow ? b.oppFollowPlays / b.oppFollowOpportunities : 0.78;
  const multiLeadRate = hasLeads ? b.multiCardLeads / b.leadPlays : 0.45;
  const oppFollowScore = clamp(50 + ((oppFollowRate - 0.78) / 0.18) * 38, 10, 95);
  const multiLeadScore = clamp(50 + ((multiLeadRate - 0.45) / 0.22) * 35, 10, 95);
  const tempoScore = Math.round(
    hasOppFollow && hasLeads
      ? oppFollowScore * 0.62 + multiLeadScore * 0.38
      : hasOppFollow
        ? oppFollowScore
        : multiLeadScore,
  );
  const tempoParts: string[] = [];
  if (hasOppFollow) tempoParts.push(`응수 ${Math.round(oppFollowRate * 100)}%`);
  if (hasLeads) tempoParts.push(`다장 ${Math.round(multiLeadRate * 100)}%`);
  const tempoDetail = tempoParts.length > 0 ? tempoParts.join(' · ') : '-';

  // 3) 파트너 서포트 (고급 카드 교환률 기준 55% + 파트너 트릭 양보율 기준 72%)
  const hasExchange = b.exchangesCount > 0;
  const hasPartnerFollow = b.partnerFollowOpportunities > 0;
  const goodExchangeRate = hasExchange ? b.partnerGoodExchanges / b.exchangesCount : 0.55;
  const partnerYieldRate = hasPartnerFollow
    ? b.partnerYields / b.partnerFollowOpportunities
    : 0.72;
  const exchangeScore = clamp(50 + ((goodExchangeRate - 0.55) / 0.28) * 38, 10, 95);
  const yieldScore = clamp(50 + ((partnerYieldRate - 0.72) / 0.22) * 38, 10, 95);
  const supportScore = Math.round(
    hasExchange && hasPartnerFollow
      ? exchangeScore * 0.5 + yieldScore * 0.5
      : hasExchange
        ? exchangeScore
        : yieldScore,
  );
  const supportParts: string[] = [];
  if (hasExchange) supportParts.push(`교환 ${Math.round(goodExchangeRate * 100)}%`);
  if (hasPartnerFollow) supportParts.push(`양보 ${Math.round(partnerYieldRate * 100)}%`);
  const supportDetail = supportParts.length > 0 ? supportParts.join(' · ') : '-';

  // 4) 위기 방어 & 폭탄 운용 (고득점·상대 2장 이하 위기 시 방어율 + 폭탄 끼어들기 비율)
  const hasClutch = b.clutchDefenseOpportunities > 0;
  const hasBombs = b.bombsPlayed > 0;
  const clutchRate = hasClutch ? b.clutchDefensePlays / b.clutchDefenseOpportunities : 0.75;
  const clutchScore = hasClutch
    ? clamp(Math.round(clutchRate * 100), 5, 100)
    : hasBombs
      ? clamp(Math.round((b.interruptBombs / b.bombsPlayed) * 100), 10, 95)
      : 50;
  const clutchParts: string[] = [];
  if (hasClutch) clutchParts.push(`방어 ${Math.round(clutchRate * 100)}%`);
  if (hasBombs) clutchParts.push(`끼어들기 ${roundPct(b.interruptBombs, b.bombsPlayed)}%`);
  const clutchDetail = clutchParts.length > 0 ? clutchParts.join(' · ') : '기록 없음';

  // 종합 공격↔수비 스펙트럼 지수 (0=극수비, 50=균형, 100=극공격)
  const weightedSignals: Array<{ value: number; weight: number }> = [
    { value: tichuScore, weight: 0.36 },
  ];
  if (hasOppFollow || hasLeads) {
    weightedSignals.push({ value: tempoScore, weight: 0.3 });
  }
  if (hasExchange || hasPartnerFollow) {
    // 파트너 서포트가 높을수록 수비·서포트 축(낮은 styleIndex)으로 이동
    weightedSignals.push({ value: 100 - supportScore, weight: 0.24 });
  }
  if (b.bombsPlayed >= 2) {
    const interruptRatio = b.interruptBombs / b.bombsPlayed;
    const bombAggScore = clamp(50 + ((interruptRatio - 0.5) / 0.4) * 38, 10, 92);
    weightedSignals.push({ value: bombAggScore, weight: 0.1 });
  }

  const totalWeight = weightedSignals.reduce((acc, s) => acc + s.weight, 0);
  const rawIndex =
    totalWeight > 0
      ? weightedSignals.reduce((acc, s) => acc + s.value * s.weight, 0) / totalWeight
      : 50;
  const styleIndex = clamp(Math.round(rawIndex), 5, 95);

  const style: PlayStyle =
    styleIndex >= 58 ? 'aggressive' : styleIndex <= 42 ? 'defensive' : 'balanced';

  const { archetype, summary } = buildArchetypeAndSummary(style, {
    tichuScore,
    tempoScore,
    supportScore,
    clutchScore,
    hasClutch,
    tichuCalls: b.tichuCalls,
    tichuSuccessRate: b.tichuCalls > 0 ? b.tichuSuccesses / b.tichuCalls : 0,
  });

  const axes: PlaystyleAxisMetric[] = [
    {
      key: 'tichu',
      label: '티츄 적극성',
      score: tichuScore,
      detail: tichuDetail,
      hasData: true,
    },
    {
      key: 'tempo',
      label: '트릭 주도권',
      score: tempoScore,
      detail: tempoDetail,
      hasData: hasOppFollow || hasLeads,
    },
    {
      key: 'support',
      label: '파트너 서포트',
      score: supportScore,
      detail: supportDetail,
      hasData: hasExchange || hasPartnerFollow,
    },
    {
      key: 'clutch',
      label: '위기 방어 · 폭탄',
      score: clutchScore,
      detail: clutchDetail,
      hasData: hasClutch || hasBombs,
    },
  ];

  return {
    ready: true,
    roundsTracked: b.roundsTracked,
    minRounds: MIN_ROUNDS_FOR_ANALYSIS,
    style,
    styleLabel: STYLE_LABELS[style],
    styleIndex,
    archetype,
    summary,
    axes,
  };
}

function buildArchetypeAndSummary(
  style: PlayStyle,
  ctx: {
    tichuScore: number;
    tempoScore: number;
    supportScore: number;
    clutchScore: number;
    hasClutch: boolean;
    tichuCalls: number;
    tichuSuccessRate: number;
  },
): { archetype: string; summary: string } {
  if (style === 'aggressive') {
    if (ctx.tichuScore >= 65 && ctx.tichuCalls >= 2 && ctx.tichuSuccessRate >= 0.65) {
      return {
        archetype: '정확한 승부사',
        summary: '과감한 티츄 선언과 높은 성공률로 라운드를 주도하는 공격형 플레이어입니다.',
      };
    }
    if (ctx.tichuScore >= 65) {
      return {
        archetype: '과감한 승부사',
        summary: '적극적인 티츄 선언과 승부수로 큰 점수 차를 노리는 공격적인 스타일입니다.',
      };
    }
    if (ctx.tempoScore >= 65) {
      return {
        archetype: '속공 템포형',
        summary: '다장 선공과 적극적인 트릭 응수로 판의 흐름을 빠르게 가져가는 스타일입니다.',
      };
    }
    return {
      archetype: '주도권 장악형',
      summary: '상대의 흐름을 끊고 주도권을 적극적으로 챙겨가는 공격 성향입니다.',
    };
  }

  if (style === 'defensive') {
    if (ctx.supportScore >= 65) {
      return {
        archetype: '든든한 파트너 서포터',
        summary: '좋은 패 교환과 양보로 파트너를 밀어주며 팀 승리를 만드는 서포트형입니다.',
      };
    }
    if (ctx.hasClutch && ctx.clutchScore >= 75) {
      return {
        archetype: '철벽 포인트 수비수',
        summary: '무리한 선언을 줄이고 고득점 트릭과 상대 완주를 정확히 견제하는 수비형입니다.',
      };
    }
    return {
      archetype: '신중한 안정형',
      summary: '리스크를 낮추고 확실한 기회에만 움직이는 안정 중심의 수비 성향입니다.',
    };
  }

  if (ctx.supportScore >= 60 && ctx.tempoScore >= 58) {
    return {
      archetype: '올라운드 전략가',
      summary: '파트너 서포트와 트릭 주도권을 상황에 맞게 유연하게 오가는 균형형입니다.',
    };
  }
  if (ctx.tichuCalls >= 2 && ctx.tichuSuccessRate >= 0.7) {
    return {
      archetype: '실속파 밸런서',
      summary: '무리하지 않으면서도 잡을 기회는 확실히 챙기는 안정적인 균형 성향입니다.',
    };
  }
  return {
    archetype: '상황 맞춤형 밸런서',
    summary: '공격과 수비 어느 한쪽으로 치우치지 않고 패에 맞춰 유연하게 플레이하는 스타일입니다.',
  };
}
