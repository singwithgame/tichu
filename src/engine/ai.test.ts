import { describe, expect, it } from 'vitest';
import {
  buildAiView,
  decideAiBombInterrupt,
  decideDragonGiftRecipient,
  decideExchange,
  decideGrandTichu,
  decideSmallTichu,
  decideTurnAction,
} from './ai';
import {
  ALL_SEATS,
  createMatch,
  declareGrandTichu,
  declareSmallTichu,
  passTurn,
  playCards,
  resolveDragonGift,
  resolveSeatPlayStyles,
  startNextRound,
  submitAllExchanges,
} from './game';
import type {
  Card,
  Difficulty,
  GameState,
  PlayStyle,
  SeatDifficulties,
  SeatPlayStyleSettings,
  Suit,
} from './types';

function c(suit: Suit, rank: number): Card {
  return { id: `${suit}-${rank}`, suit, rank, special: null };
}
const DRAGON: Card = { id: 'special-dragon', suit: null, rank: 16, special: 'dragon' };
const PHOENIX: Card = { id: 'special-phoenix', suit: null, rank: 15, special: 'phoenix' };

/** AI 4명으로 한 라운드를 끝까지 자동 시뮬레이션 (오류/무한루프/점수 보존 검증) */
function simulateOneRound(state: GameState, seat0Diff: Difficulty = 'normal'): GameState {
  let s = state;

  // 1) 라지 티츄 결정
  for (const seat of ALL_SEATS) {
    const view = buildAiView(s, seat, seat === 0 ? seat0Diff : undefined);
    const wantsGrand = decideGrandTichu(view);
    s = declareGrandTichu(s, seat, wantsGrand);
  }
  expect(s.phase).toBe('exchange');

  // 2) 3장 동시 교환
  const selections = {
    0: decideExchange(buildAiView(s, 0, seat0Diff)),
    1: decideExchange(buildAiView(s, 1)),
    2: decideExchange(buildAiView(s, 2)),
    3: decideExchange(buildAiView(s, 3)),
  };
  s = submitAllExchanges(s, selections, true);
  expect(s.phase).toBe('playing');

  // 3) 본 게임 루프
  let steps = 0;
  const MAX_STEPS = 400;

  while (s.phase === 'playing' || s.phase === 'dragon_gift') {
    steps++;
    if (steps > MAX_STEPS) {
      throw new Error(`무한 루프 감지! (round=${s.roundNumber}, turn=${s.currentTurn})`);
    }

    if (s.phase === 'dragon_gift' && s.pendingDragonGift) {
      const winner = s.pendingDragonGift.winner;
      const view = buildAiView(s, winner, winner === 0 ? seat0Diff : undefined);
      const recipient = decideDragonGiftRecipient(view);
      s = resolveDragonGift(s, recipient);
      continue;
    }

    // 스몰 티츄 기회 확인
    for (const seat of ALL_SEATS) {
      if (decideSmallTichu(s, seat)) {
        s = declareSmallTichu(s, seat);
      }
    }

    // 비차례 폭탄 끼어들기 기회 확인
    let bombed = false;
    if (s.trick.currentCombo && s.trick.currentCombo.type !== 'dog') {
      for (const seat of ALL_SEATS) {
        if (seat === s.currentTurn || s.hands[seat].length === 0) continue;
        const view = buildAiView(s, seat, seat === 0 ? seat0Diff : undefined);
        const bomb = decideAiBombInterrupt(view);
        if (bomb) {
          s = playCards(s, seat, bomb.cards.map((card) => card.id));
          bombed = true;
          break;
        }
      }
    }
    if (bombed) continue;

    // 현재 턴 플레이어 행동
    const turnSeat = s.currentTurn;
    const view = buildAiView(s, turnSeat, turnSeat === 0 ? seat0Diff : undefined);
    const decision = decideTurnAction(view);

    if (decision.action === 'pass') {
      s = passTurn(s, turnSeat);
    } else {
      s = playCards(s, turnSeat, decision.cardIds!, {
        wishRank: decision.wishRank,
      });
    }
  }

  return s;
}

describe('AI 공정성 및 기본 상식 가드레일 검증', () => {
  it('입문(beginner) 난이도도 상대에게 용·봉황·A·폭탄 조각을 절대 넘기지 않는다', () => {
    const diffs: SeatDifficulties = { 1: 'beginner', 2: 'beginner', 3: 'beginner' };
    let s = createMatch(diffs, 123);
    for (const seat of ALL_SEATS) s = declareGrandTichu(s, seat, false);

    // 입문 파트너(2번)에게 용, 봉황, A 2장, 8 포카드 폭탄 + 낮은 카드들을 쥐어줌
    const testHand: Card[] = [
      DRAGON,
      PHOENIX,
      c('jade', 14),
      c('star', 14),
      c('jade', 8),
      c('sword', 8),
      c('pagoda', 8),
      c('star', 8),
      c('jade', 2),
      c('star', 3),
      c('sword', 4),
      c('pagoda', 6),
      c('jade', 7),
      c('star', 9),
    ];
    s = { ...s, hands: { ...s.hands, 2: testHand } };

    const view = buildAiView(s, 2, 'beginner');
    const ex = decideExchange(view);

    // 상대에게 준 카드에 용/봉황/A/폭탄(8)이 절대 없어야 함!
    for (const givenToOpp of [ex.toLeft, ex.toRight]) {
      expect(givenToOpp.special).not.toBe('dragon');
      expect(givenToOpp.special).not.toBe('phoenix');
      expect(givenToOpp.rank).not.toBe(14);
      expect(givenToOpp.rank).not.toBe(8);
    }
  });

  it('파트너가 라지 티츄를 선언하면 입문 난이도도 최강 카드(용)를 파트너에게 밀어준다', () => {
    const diffs: SeatDifficulties = { 1: 'hard', 2: 'beginner', 3: 'hard' };
    let s = createMatch(diffs, 456);
    s = declareGrandTichu(s, 0, true); // 나(0)가 라지 티츄 선언!
    s = declareGrandTichu(s, 1, false);
    s = declareGrandTichu(s, 2, false);
    s = declareGrandTichu(s, 3, false);

    // 파트너(2번) 손에 용을 포함시킴
    const partnerHand = [...s.hands[2].slice(0, 13), DRAGON];
    s = { ...s, hands: { ...s.hands, 2: partnerHand } };

    const ex = decideExchange(buildAiView(s, 2, 'beginner'));
    expect(ex.toPartner.special).toBe('dragon');
  });

  it('용 트릭 양도 시 이미 1등으로 나간 상대 대신 카드가 많이 남은 상대에게 넘긴다', () => {
    const diffs: SeatDifficulties = { 1: 'hard', 2: 'beginner', 3: 'hard' };
    let s = createMatch(diffs, 789);
    for (const seat of ALL_SEATS) s = declareGrandTichu(s, seat, false);
    s = {
      ...s,
      finishOrder: [1], // 1번 상대가 이미 1등 완주
      hands: {
        0: [c('jade', 9)],
        1: [],
        2: [c('star', 10)],
        3: [c('jade', 3), c('star', 4), c('sword', 5), c('pagoda', 6), c('jade', 7)],
      },
    };
    const recipient = decideDragonGiftRecipient(buildAiView(s, 2, 'beginner'));
    expect(recipient).toBe(3); // 1등 완주한 1번이 아닌 5장 남은 3번에게 양도!
  });
});

describe('대규모 AI 자동 시뮬레이션 (100+ 라운드 무결점 검증)', () => {
  it('다양한 좌석별 난이도 조합으로 20개의 1000점 공식 매치(120+ 라운드)가 에러 없이 완주된다', () => {
    const configs: SeatDifficulties[] = [
      { 1: 'beginner', 2: 'beginner', 3: 'beginner' },
      { 1: 'normal', 2: 'normal', 3: 'normal' },
      { 1: 'hard', 2: 'hard', 3: 'hard' },
      { 1: 'hard', 2: 'beginner', 3: 'hard' }, // 사용자 제안: 하드코어 도전 모드!
    ];

    let totalRounds = 0;

    for (let m = 0; m < 20; m++) {
      const diffs = configs[m % configs.length];
      let s = createMatch(diffs, 1000 + m * 17);
      let roundCount = 0;

      while (s.phase !== 'match_over') {
        roundCount++;
        totalRounds++;
        expect(roundCount).toBeLessThan(60); // 비정상적인 무한 매치 방지

        s = simulateOneRound(s, m % 2 === 0 ? 'normal' : 'hard');

        // 매 라운드 점수 보존 불변성 검증!
        const bd = s.lastRoundBreakdown!;
        expect(bd).not.toBeNull();
        if (bd.oneTwoTeam) {
          expect(bd.cardPoints.our + bd.cardPoints.opp).toBe(200);
        } else {
          expect(bd.cardPoints.our + bd.cardPoints.opp).toBe(100);
        }

        if (s.phase === 'round_summary') {
          s = startNextRound(s, 5000 + m * 100 + roundCount);
        }
      }

      // 1000점 매치 종료 불변성 검증
      expect(s.matchWinner).not.toBeNull();
      expect(Math.max(s.scores.our, s.scores.opp)).toBeGreaterThanOrEqual(1000);
      expect(s.scores.our).not.toBe(s.scores.opp);
    }

    expect(totalRounds).toBeGreaterThanOrEqual(100);
  });

  it('성향(공격/균형/수비) 및 랜덤 배정이 정상 동작하고 공격 성향이 수비 성향보다 티츄 선언을 더 자주 한다', () => {
    const validStyles = new Set<PlayStyle>(['aggressive', 'balanced', 'defensive']);
    const seenRandom = new Set<PlayStyle>();

    // 랜덤 설정이 여러 시드에서 실제 3가지 성향으로 다양하게 확정되는지 확인
    for (let seed = 1; seed <= 30; seed++) {
      const resolved = resolveSeatPlayStyles(
        { 1: 'random', 2: 'aggressive', 3: 'random' },
        seed,
      );
      expect(validStyles.has(resolved[1])).toBe(true);
      expect(resolved[2]).toBe('aggressive');
      expect(validStyles.has(resolved[3])).toBe(true);
      seenRandom.add(resolved[1]);
      seenRandom.add(resolved[3]);
    }
    expect(seenRandom.size).toBe(3);

    // 동일한 40개 시드에서 공격 성향 vs 수비 성향의 티츄 선언 빈도 비교
    const diffs: SeatDifficulties = { 1: 'hard', 2: 'hard', 3: 'hard' };
    const aggSettings: SeatPlayStyleSettings = {
      1: 'aggressive',
      2: 'aggressive',
      3: 'aggressive',
    };
    const defSettings: SeatPlayStyleSettings = {
      1: 'defensive',
      2: 'defensive',
      3: 'defensive',
    };

    let aggCalls = 0;
    let defCalls = 0;

    for (let i = 0; i < 40; i++) {
      const seed = 9000 + i * 31;
      const sAgg = simulateOneRound(createMatch(diffs, seed, aggSettings), 'hard');
      const sDef = simulateOneRound(createMatch(diffs, seed, defSettings), 'hard');

      aggCalls += sAgg.lastRoundBreakdown!.tichuAdjustments.filter((a) => a.seat !== 0).length;
      defCalls += sDef.lastRoundBreakdown!.tichuAdjustments.filter((a) => a.seat !== 0).length;
    }

    expect(aggCalls).toBeGreaterThan(defCalls);
  });
});
