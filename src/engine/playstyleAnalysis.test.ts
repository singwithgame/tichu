import { describe, expect, it } from 'vitest';
import {
  createMatch,
  declareGrandTichu,
  declareSmallTichu,
  passTurn,
  playCards,
  submitAllExchanges,
} from './game';
import {
  analyzePlayerPlaystyle,
  createEmptyBehaviorStats,
  mergeBehaviorStats,
  MIN_ROUNDS_FOR_ANALYSIS,
} from './playstyleAnalysis';
import type { Card, GameState, PlayerBehaviorStats, Suit } from './types';
import { EMPTY_STATS, formatStatsForShare } from '../utils/storage';

function c(suit: Suit, rank: number): Card {
  return { id: `${suit}-${rank}`, suit, rank, special: null };
}

function sp(kind: 'mahjong' | 'dog' | 'phoenix' | 'dragon'): Card {
  const rankMap = { dog: 0, mahjong: 1, phoenix: 15, dragon: 16 };
  return { id: `special-${kind}`, suit: null, rank: rankMap[kind], special: kind };
}

function setupPlayingState(seed = 101): GameState {
  let state = createMatch({ 1: 'normal', 2: 'normal', 3: 'normal' }, seed);
  for (const seat of [0, 1, 2, 3] as const) {
    state = declareGrandTichu(state, seat, false);
  }
  const selections = {
    0: {
      toLeft: state.hands[0][0],
      toPartner: state.hands[0][1],
      toRight: state.hands[0][2],
    },
    1: {
      toLeft: state.hands[1][0],
      toPartner: state.hands[1][1],
      toRight: state.hands[1][2],
    },
    2: {
      toLeft: state.hands[2][0],
      toPartner: state.hands[2][1],
      toRight: state.hands[2][2],
    },
    3: {
      toLeft: state.hands[3][0],
      toPartner: state.hands[3][1],
      toRight: state.hands[3][2],
    },
  };
  return submitAllExchanges(state, selections, true);
}

describe('플레이 성향 분석 모델 (playstyleAnalysis)', () => {
  it('최소 라운드(10R) 미만이면 수집 중 상태를 반환한다', () => {
    const emptyRes = analyzePlayerPlaystyle(createEmptyBehaviorStats());
    expect(emptyRes.ready).toBe(false);
    expect(emptyRes.roundsTracked).toBe(0);
    expect(emptyRes.minRounds).toBe(MIN_ROUNDS_FOR_ANALYSIS);

    const partial: PlayerBehaviorStats = {
      ...createEmptyBehaviorStats(),
      roundsTracked: 7,
      tichuCalls: 2,
    };
    const partialRes = analyzePlayerPlaystyle(partial);
    expect(partialRes.ready).toBe(false);
    expect(partialRes.roundsTracked).toBe(7);
    expect(partialRes.summary).toContain('3라운드');
  });

  it('공격적 / 균형 / 수비적 프로파일을 정확히 구분 판정한다', () => {
    const aggressiveData: PlayerBehaviorStats = {
      roundsTracked: 20,
      tichuCalls: 5,
      grandTichuCalls: 1,
      tichuSuccesses: 4,
      leadPlays: 30,
      multiCardLeads: 20,
      oppFollowOpportunities: 40,
      oppFollowPlays: 36,
      exchangesCount: 20,
      partnerGoodExchanges: 6,
      partnerFollowOpportunities: 12,
      partnerYields: 6,
      dogPlays: 2,
      bombsPlayed: 5,
      interruptBombs: 4,
      clutchDefenseOpportunities: 10,
      clutchDefensePlays: 8,
    };
    const agg = analyzePlayerPlaystyle(aggressiveData);
    expect(agg.ready).toBe(true);
    expect(agg.style).toBe('aggressive');
    expect(agg.styleLabel).toBe('공격적');
    expect(agg.styleIndex).toBeGreaterThanOrEqual(58);
    expect(agg.archetype).toBe('정확한 승부사');
    expect(agg.axes).toHaveLength(4);

    const balancedData: PlayerBehaviorStats = {
      roundsTracked: 20,
      tichuCalls: 2,
      grandTichuCalls: 0,
      tichuSuccesses: 1,
      leadPlays: 28,
      multiCardLeads: 13,
      oppFollowOpportunities: 40,
      oppFollowPlays: 31,
      exchangesCount: 20,
      partnerGoodExchanges: 11,
      partnerFollowOpportunities: 14,
      partnerYields: 10,
      dogPlays: 4,
      bombsPlayed: 2,
      interruptBombs: 1,
      clutchDefenseOpportunities: 10,
      clutchDefensePlays: 8,
    };
    const bal = analyzePlayerPlaystyle(balancedData);
    expect(bal.ready).toBe(true);
    expect(bal.style).toBe('balanced');
    expect(bal.styleLabel).toBe('균형');
    expect(bal.styleIndex).toBeGreaterThan(42);
    expect(bal.styleIndex).toBeLessThan(58);

    const defensiveData: PlayerBehaviorStats = {
      roundsTracked: 20,
      tichuCalls: 1,
      grandTichuCalls: 0,
      tichuSuccesses: 1,
      leadPlays: 22,
      multiCardLeads: 7,
      oppFollowOpportunities: 40,
      oppFollowPlays: 28,
      exchangesCount: 20,
      partnerGoodExchanges: 16,
      partnerFollowOpportunities: 16,
      partnerYields: 15,
      dogPlays: 6,
      bombsPlayed: 4,
      interruptBombs: 1,
      clutchDefenseOpportunities: 12,
      clutchDefensePlays: 11,
    };
    const def = analyzePlayerPlaystyle(defensiveData);
    expect(def.ready).toBe(true);
    expect(def.style).toBe('defensive');
    expect(def.styleLabel).toBe('수비적');
    expect(def.styleIndex).toBeLessThanOrEqual(42);
    expect(def.archetype).toBe('든든한 파트너 서포터');
  });

  it('mergeBehaviorStats는 두 라운드 통계를 정확히 합산한다', () => {
    const a: PlayerBehaviorStats = { ...createEmptyBehaviorStats(), roundsTracked: 1, tichuCalls: 1, dogPlays: 1 };
    const b: PlayerBehaviorStats = { ...createEmptyBehaviorStats(), roundsTracked: 1, bombsPlayed: 2, interruptBombs: 1 };
    const merged = mergeBehaviorStats(a, b);
    expect(merged.roundsTracked).toBe(2);
    expect(merged.tichuCalls).toBe(1);
    expect(merged.dogPlays).toBe(1);
    expect(merged.bombsPlayed).toBe(2);
    expect(merged.interruptBombs).toBe(1);
  });

  it('게임 엔진이 사용자(좌석 0)의 교환·선공·양보·위기방어·폭탄·소원강제를 정확히 추적한다', () => {
    // 1) 교환: 파트너에게 A를 건네면 partnerGoodExchanges === 1
    let s = createMatch({ 1: 'normal', 2: 'normal', 3: 'normal' }, 55);
    for (const seat of [0, 1, 2, 3] as const) {
      s = declareGrandTichu(s, seat, false);
    }
    const aceForPartner = c('star', 14);
    s = {
      ...s,
      hands: {
        ...s.hands,
        0: [
          c('jade', 2),
          c('sword', 3),
          aceForPartner,
          ...s.hands[0].filter(
            (card) => card.id !== 'jade-2' && card.id !== 'sword-3' && card.id !== 'star-14',
          ).slice(0, 11),
        ],
      },
    };
    const ex = {
      0: { toLeft: s.hands[0][0], toPartner: aceForPartner, toRight: s.hands[0][1] },
      1: { toLeft: s.hands[1][0], toPartner: s.hands[1][1], toRight: s.hands[1][2] },
      2: { toLeft: s.hands[2][0], toPartner: s.hands[2][1], toRight: s.hands[2][2] },
      3: { toLeft: s.hands[3][0], toPartner: s.hands[3][1], toRight: s.hands[3][2] },
    };
    s = submitAllExchanges(s, ex, true);
    expect(s.currentRoundBehavior?.exchangesCount).toBe(1);
    expect(s.currentRoundBehavior?.partnerGoodExchanges).toBe(1);

    // 2) 다장 선공 + 개(Dog)
    let p = setupPlayingState(77);
    p = {
      ...p,
      currentTurn: 0,
      currentRoundBehavior: createEmptyBehaviorStats(),
      hands: {
        0: [sp('dog'), c('jade', 5), c('star', 5), c('sword', 12), c('pagoda', 14)],
        1: [c('jade', 3), c('sword', 10)],
        2: [c('pagoda', 6), c('star', 11)],
        3: [c('jade', 10), c('star', 13)],
      },
    };
    p = playCards(p, 0, [c('jade', 5).id, c('star', 5).id]);
    expect(p.currentRoundBehavior?.leadPlays).toBe(1);
    expect(p.currentRoundBehavior?.multiCardLeads).toBe(1);

    // 3) 파트너 트릭에 자발적 양보(패스) → partnerFollowOpportunities +1, partnerYields +1
    let py = setupPlayingState(88);
    py = {
      ...py,
      currentTurn: 0,
      currentRoundBehavior: createEmptyBehaviorStats(),
      hands: {
        0: [c('star', 12), c('jade', 3)],
        1: [c('sword', 4)],
        2: [c('pagoda', 7)],
        3: [c('star', 2)],
      },
      trick: {
        pile: [c('jade', 9)],
        currentCombo: {
          type: 'single',
          cards: [c('jade', 9)],
          mainRank: 9,
          length: 1,
          isBomb: false,
          phoenixAsRank: null,
        },
        lastPlayer: 2,
        passedSeats: [3],
        history: [],
      },
    };
    py = passTurn(py, 0);
    expect(py.currentRoundBehavior?.partnerFollowOpportunities).toBe(1);
    expect(py.currentRoundBehavior?.partnerYields).toBe(1);
    expect(py.currentRoundBehavior?.oppFollowOpportunities).toBe(0);

    // 4) 상대 15점 트릭(K+5) 위기 방어 응수 + 소원 강제 제외 확인
    let clutch = setupPlayingState(99);
    clutch = {
      ...clutch,
      currentTurn: 0,
      currentRoundBehavior: createEmptyBehaviorStats(),
      hands: {
        0: [c('star', 14), c('jade', 8)],
        1: [c('sword', 4), c('pagoda', 3), c('star', 2)],
        2: [c('pagoda', 7)],
        3: [c('star', 3), c('jade', 4), c('sword', 2)],
      },
      trick: {
        pile: [c('jade', 5), c('sword', 13)],
        currentCombo: {
          type: 'single',
          cards: [c('sword', 13)],
          mainRank: 13,
          length: 1,
          isBomb: false,
          phoenixAsRank: null,
        },
        lastPlayer: 3,
        passedSeats: [],
        history: [],
      },
    };
    const clutchAfter = playCards(clutch, 0, [c('star', 14).id]);
    expect(clutchAfter.currentRoundBehavior?.oppFollowOpportunities).toBe(1);
    expect(clutchAfter.currentRoundBehavior?.oppFollowPlays).toBe(1);
    expect(clutchAfter.currentRoundBehavior?.clutchDefenseOpportunities).toBe(1);
    expect(clutchAfter.currentRoundBehavior?.clutchDefensePlays).toBe(1);

    // 소원(14)이 강제된 상태에서는 자발적 선택 기회로 카운트하지 않음!
    const forcedWishAfter = playCards({ ...clutch, activeWish: 14 }, 0, [c('star', 14).id]);
    expect(forcedWishAfter.currentRoundBehavior?.oppFollowOpportunities).toBe(0);
    expect(forcedWishAfter.currentRoundBehavior?.clutchDefenseOpportunities).toBe(0);

    // 5) 폭탄 끼어들기 + 스몰 티츄 1등 완주 시 breakdown.playerBehavior 기록 확인
    let bombFin = setupPlayingState(105);
    bombFin = declareSmallTichu(
      { ...bombFin, hands: { ...bombFin.hands }, hasPlayedCard: { 0: false, 1: false, 2: false, 3: false } },
      0,
    );
    bombFin = {
      ...bombFin,
      currentTurn: 1, // 내 차례 아님 → 폭탄 끼어들기
      finishOrder: [2], // 파트너 1등 아님, 아래에서 내가 1등 테스트 위해 빈 배열로 설정
    };
    bombFin = {
      ...bombFin,
      finishOrder: [],
      currentRoundBehavior: createEmptyBehaviorStats(),
      hands: {
        0: [c('jade', 7), c('sword', 7), c('pagoda', 7), c('star', 7)],
        1: [c('sword', 4)],
        2: [],
        3: [c('star', 3)],
      },
      trick: {
        pile: [c('jade', 10)],
        currentCombo: {
          type: 'single',
          cards: [c('jade', 10)],
          mainRank: 10,
          length: 1,
          isBomb: false,
          phoenixAsRank: null,
        },
        lastPlayer: 3,
        passedSeats: [],
        history: [],
      },
    };
    // 2명이 이미 완주 상태가 아니므로 finishOrder: [1, 3] → 내가 3번째가 아닌 1등 완주로 원투 유도
    bombFin = {
      ...bombFin,
      finishOrder: [],
      hands: {
        0: [c('jade', 7), c('sword', 7), c('pagoda', 7), c('star', 7)],
        1: [c('sword', 4)],
        2: [c('star', 14)],
        3: [c('star', 3)],
      },
    };
    bombFin = playCards(bombFin, 0, ['jade-7', 'sword-7', 'pagoda-7', 'star-7']);
    expect(bombFin.currentRoundBehavior?.bombsPlayed).toBe(1);
    expect(bombFin.currentRoundBehavior?.interruptBombs).toBe(1);
    // 파트너가 바로 완주해 우리 팀 원투 종료 → breakdown.playerBehavior 확인
    bombFin = { ...bombFin, currentTurn: 2, trick: { pile: [], currentCombo: null, lastPlayer: null, passedSeats: [], history: [] } };
    bombFin = playCards(bombFin, 2, ['star-14']);
    expect(bombFin.phase).toBe('round_summary');
    expect(bombFin.lastRoundBreakdown?.playerBehavior?.roundsTracked).toBe(1);
    expect(bombFin.lastRoundBreakdown?.playerBehavior?.tichuCalls).toBe(1);
    expect(bombFin.lastRoundBreakdown?.playerBehavior?.tichuSuccesses).toBe(1);
    expect(bombFin.lastRoundBreakdown?.playerBehavior?.bombsPlayed).toBe(1);
    expect(bombFin.lastRoundBreakdown?.playerBehavior?.interruptBombs).toBe(1);
  });

  it('formatStatsForShare는 10라운드 이상 누적 시 내 성향 요약을 포함한다', () => {
    const underMin = formatStatsForShare({
      ...EMPTY_STATS,
      roundsPlayed: 5,
      behavior: { ...createEmptyBehaviorStats(), roundsTracked: 5 },
    });
    expect(underMin).not.toContain('내 성향');

    const readyText = formatStatsForShare({
      ...EMPTY_STATS,
      matchesPlayed: 2,
      matchesWon: 1,
      matchesLost: 1,
      roundsPlayed: 15,
      behavior: {
        ...createEmptyBehaviorStats(),
        roundsTracked: 15,
        tichuCalls: 4,
        tichuSuccesses: 3,
        leadPlays: 20,
        multiCardLeads: 14,
        oppFollowOpportunities: 30,
        oppFollowPlays: 27,
        exchangesCount: 15,
        partnerGoodExchanges: 5,
        partnerFollowOpportunities: 10,
        partnerYields: 5,
      },
    });
    expect(readyText).toContain('🎯 내 성향: 공격적');
  });
});
