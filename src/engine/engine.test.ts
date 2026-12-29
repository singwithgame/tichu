import { describe, expect, it } from 'vitest';
import {
  canBeat,
  detectCombination,
  findAllPlayableBombs,
  generateAllLegalPlays,
  mustFulfillWish,
} from './combos';
import { createDeck, sumCardPoints } from './deck';
import {
  beginPlayAfterExchange,
  createMatch,
  declareGrandTichu,
  declareSmallTichu,
  passTurn,
  playCards,
  resolveDragonGift,
  selectWish,
  submitAllExchanges,
} from './game';
import type { Card, GameState, Seat, SeatDifficulties, Suit } from './types';

// 테스트용 카드 생성 헬퍼
function c(suit: Suit, rank: number): Card {
  return { id: `${suit}-${rank}`, suit, rank, special: null };
}
const DOG: Card = { id: 'special-dog', suit: null, rank: 0, special: 'dog' };
const MAHJONG: Card = { id: 'special-mahjong', suit: null, rank: 1, special: 'mahjong' };
const PHOENIX: Card = { id: 'special-phoenix', suit: null, rank: 15, special: 'phoenix' };
const DRAGON: Card = { id: 'special-dragon', suit: null, rank: 16, special: 'dragon' };

const DEFAULT_DIFFS: SeatDifficulties = { 1: 'normal', 2: 'normal', 3: 'normal' };

describe('덱과 카드 점수 불변성', () => {
  it('56장 구성과 전체 카드 점수 합계가 정확히 100점이어야 한다', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(56);
    expect(new Set(deck.map((card) => card.id)).size).toBe(56);
    expect(sumCardPoints(deck)).toBe(100);
  });
});

describe('공식 티츄 족보 판별 및 대소 비교', () => {
  it('봉황 싱글: 선공 1.5, 후공 +0.5, 용 위에는 불가', () => {
    const leadPhoenix = detectCombination([PHOENIX], null)!;
    expect(leadPhoenix.type).toBe('single');
    expect(leadPhoenix.mainRank).toBe(1.5);

    const two = detectCombination([c('jade', 2)], leadPhoenix)!;
    expect(canBeat(two, leadPhoenix)).toBe(true);
    const mahjong = detectCombination([MAHJONG], leadPhoenix)!;
    expect(canBeat(mahjong, leadPhoenix)).toBe(false);

    // 10 위에 봉황 → 10.5 → 다른 10으로는 못 이기고 J(11)로 이김
    const ten = detectCombination([c('jade', 10)], null)!;
    const phoenixOnTen = detectCombination([PHOENIX], ten)!;
    expect(phoenixOnTen.mainRank).toBe(10.5);
    expect(canBeat(phoenixOnTen, ten)).toBe(true);
    expect(canBeat(detectCombination([c('star', 10)], phoenixOnTen)!, phoenixOnTen)).toBe(false);
    expect(canBeat(detectCombination([c('star', 11)], phoenixOnTen)!, phoenixOnTen)).toBe(true);

    // A(14) 위에 봉황 → 14.5 → 용(16)으로만 이길 수 있음
    const ace = detectCombination([c('jade', 14)], null)!;
    const phoenixOnAce = detectCombination([PHOENIX], ace)!;
    expect(phoenixOnAce.mainRank).toBe(14.5);
    expect(canBeat(phoenixOnAce, ace)).toBe(true);
    const dragon = detectCombination([DRAGON], phoenixOnAce)!;
    expect(canBeat(dragon, phoenixOnAce)).toBe(true);

    // 용 위에 봉황은 절대 불가
    const phoenixOnDragon = detectCombination([PHOENIX], dragon)!;
    expect(canBeat(phoenixOnDragon, dragon)).toBe(false);
  });

  it('봉황 와일드카드 조합 (페어, 트리플, 풀하우스, 연속페어, 스트레이트) 및 폭탄 금지', () => {
    // 페어
    const pair = detectCombination([c('jade', 9), PHOENIX])!;
    expect(pair.type).toBe('pair');
    expect(pair.mainRank).toBe(9);
    expect(pair.phoenixAsRank).toBe(9);

    // 3장 + 봉황은 포카드 폭탄이 될 수 없음
    expect(
      detectCombination([c('jade', 9), c('sword', 9), c('pagoda', 9), PHOENIX]),
    ).toBeNull();

    // 풀하우스: 7-7 + Q-Q + 봉황 → Q 트리플(12)로 높은 해석
    const fh = detectCombination([c('jade', 7), c('star', 7), c('jade', 12), c('star', 12), PHOENIX])!;
    expect(fh.type).toBe('full_house');
    expect(fh.mainRank).toBe(12);
    expect(fh.phoenixAsRank).toBe(12);

    // 풀하우스: 7-7-7-7 + 봉황은 두 종류 숫자가 아니므로 불가
    expect(
      detectCombination([c('jade', 7), c('sword', 7), c('pagoda', 7), c('star', 7), PHOENIX]),
    ).toBeNull();

    // 연속 페어: 5-5-6 + 봉황 → 5-5-6-6
    const steps = detectCombination([c('jade', 5), c('star', 5), c('jade', 6), PHOENIX])!;
    expect(steps.type).toBe('steps');
    expect(steps.mainRank).toBe(6);
    expect(steps.length).toBe(4);

    // 스트레이트: 참새(1)-2-3-4-봉황 → 1~5 스트레이트
    const strWithMahjong = detectCombination([MAHJONG, c('jade', 2), c('star', 3), c('sword', 4), PHOENIX])!;
    expect(strWithMahjong.type).toBe('straight');
    expect(strWithMahjong.mainRank).toBe(5);
    expect(strWithMahjong.phoenixAsRank).toBe(5);

    // 스트레이트: J-Q-K-A + 봉황 → 10-J-Q-K-A (14 하이, 봉황=10)
    const strAceHigh = detectCombination([c('jade', 11), c('star', 12), c('sword', 13), c('pagoda', 14), PHOENIX])!;
    expect(strAceHigh.type).toBe('straight');
    expect(strAceHigh.mainRank).toBe(14);
    expect(strAceHigh.phoenixAsRank).toBe(10);

    // 같은 문양이라도 봉황이 끼면 스트레이트 플러시 폭탄이 아니라 일반 스트레이트
    const notSf = detectCombination([c('jade', 5), c('jade', 6), c('jade', 7), c('jade', 8), PHOENIX])!;
    expect(notSf.type).toBe('straight');
    expect(notSf.isBomb).toBe(false);
  });

  it('폭탄 서열: 포카드 < 5장 스티플 < 6장 스티플, 개 위에는 폭탄 불가', () => {
    const four2 = detectCombination([c('jade', 2), c('sword', 2), c('pagoda', 2), c('star', 2)])!;
    const fourA = detectCombination([c('jade', 14), c('sword', 14), c('pagoda', 14), c('star', 14)])!;
    const sf5Low = detectCombination([
      c('jade', 2),
      c('jade', 3),
      c('jade', 4),
      c('jade', 5),
      c('jade', 6),
    ])!;
    const sf5High = detectCombination([
      c('star', 10),
      c('star', 11),
      c('star', 12),
      c('star', 13),
      c('star', 14),
    ])!;
    const sf6Low = detectCombination([
      c('pagoda', 2),
      c('pagoda', 3),
      c('pagoda', 4),
      c('pagoda', 5),
      c('pagoda', 6),
      c('pagoda', 7),
    ])!;
    const dragon = detectCombination([DRAGON])!;
    const dog = detectCombination([DOG])!;

    expect(four2.isBomb).toBe(true);
    expect(sf5Low.isBomb).toBe(true);
    expect(canBeat(four2, dragon)).toBe(true);
    expect(canBeat(fourA, four2)).toBe(true);
    expect(canBeat(sf5Low, fourA)).toBe(true);
    expect(canBeat(sf5High, sf5Low)).toBe(true);
    expect(canBeat(sf6Low, sf5High)).toBe(true);
    expect(canBeat(fourA, dog)).toBe(false);
    expect(findAllPlayableBombs([c('jade', 2), c('sword', 2), c('pagoda', 2), c('star', 2)], dog)).toHaveLength(0);
  });

  it('참새 소원 강제성: 봉황은 소원 미충족, 폭탄으로만 낼 수 있어도 강제', () => {
    const tablePairK = detectCombination([c('jade', 13), c('sword', 13)])!;
    // 소원=7, 손패에 7 포카드 폭탄 보유 → K 페어를 7 포카드 폭탄으로 깨서라도 반드시 내야 함!
    const handWith7Bomb = [c('jade', 7), c('sword', 7), c('pagoda', 7), c('star', 7), c('jade', 14)];
    expect(mustFulfillWish(handWith7Bomb, tablePairK, 7)).toBe(true);

    // 소원=7, 손패에 7 한 장 + A 페어만 있음 → K 페어 위에 7을 포함한 조합을 낼 수 없으므로 의무 없음
    const handCannotBeat = [c('jade', 7), c('jade', 14), c('star', 14)];
    expect(mustFulfillWish(handCannotBeat, tablePairK, 7)).toBe(false);

    // 소원=7, 손패에 7은 없고 봉황만 있음 → 봉황은 소원 충족 불가이므로 의무 없음
    const handOnlyPhoenix = [PHOENIX, c('jade', 14)];
    expect(mustFulfillWish(handOnlyPhoenix, null, 7)).toBe(false);
    expect(generateAllLegalPlays(handOnlyPhoenix, null, 7)).toHaveLength(0);
  });
});

describe('티츄 게임 상태 머신 (교환, 소원, 개, 용 양도, 원투, 꼴찌 정산, 1000점 매치)', () => {
  function setupPlayingState(seed = 42): GameState {
    let s = createMatch(DEFAULT_DIFFS, seed);
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      s = declareGrandTichu(s, seat, false);
    }
    const selections = {
      0: { toLeft: s.hands[0][0], toPartner: s.hands[0][13], toRight: s.hands[0][1] },
      1: { toLeft: s.hands[1][0], toPartner: s.hands[1][13], toRight: s.hands[1][1] },
      2: { toLeft: s.hands[2][0], toPartner: s.hands[2][13], toRight: s.hands[2][1] },
      3: { toLeft: s.hands[3][0], toPartner: s.hands[3][13], toRight: s.hands[3][1] },
    };
    s = submitAllExchanges(s, selections);
    expect(s.phase).toBe('exchange_review');
    s = beginPlayAfterExchange(s);
    expect(s.phase).toBe('playing');
    return s;
  }

  it('8장 선배분 → 라지 티츄 → 14장 교환 → 참새 보유자 선공 흐름이 정확히 동작한다', () => {
    const s = setupPlayingState(101);
    expect(s.hands[0]).toHaveLength(14);
    expect(s.hands[1]).toHaveLength(14);
    expect(s.hands[2]).toHaveLength(14);
    expect(s.hands[3]).toHaveLength(14);
    // 선공 좌석이 실제로 참새를 보유해야 함
    expect(s.hands[s.currentTurn].some((card) => card.special === 'mahjong')).toBe(true);
  });

  it('참새 소원 강제 플레이 및 패스 차단, 소원 이행 후 해제', () => {
    let s = setupPlayingState(7);
    // 테스트용 손패를 명시적으로 구성
    s = {
      ...s,
      currentTurn: 0,
      hands: {
        0: [MAHJONG, c('jade', 2)],
        1: [c('jade', 8), c('star', 9)],
        2: [c('sword', 10), c('pagoda', 11)],
        3: [c('star', 12), c('jade', 13)],
      },
    };
    // 0번이 참새 내고 소원 8 선택
    s = playCards(s, 0, [MAHJONG.id]);
    expect(s.phase).toBe('wish_select');
    s = selectWish(s, 8);
    expect(s.phase).toBe('playing');
    expect(s.activeWish).toBe(8);
    expect(s.currentTurn).toBe(1);

    // 1번은 8을 가지고 있으므로 9를 내거나 패스하면 에러 발생해야 함
    expect(() => playCards(s, 1, [c('star', 9).id])).toThrow();
    expect(() => passTurn(s, 1)).toThrow();

    // 1번이 8을 내면 소원 충족 및 해제!
    s = playCards(s, 1, [c('jade', 8).id]);
    expect(s.activeWish).toBeNull();
  });

  it('개(Dog) 카드: 파트너에게 선 넘김, 파트너가 이미 나갔으면 파트너 다음 활성 플레이어에게 선 넘김', () => {
    let s = setupPlayingState(8);
    s = {
      ...s,
      currentTurn: 0,
      hands: {
        0: [DOG, c('jade', 9)],
        1: [c('jade', 4)],
        2: [c('star', 6)],
        3: [c('sword', 7)],
      },
    };
    const afterDog = playCards(s, 0, [DOG.id]);
    expect(afterDog.currentTurn).toBe(2); // 파트너(2) 선공

    // 파트너(2)가 이미 나간 상황
    const sPartnerOut: GameState = {
      ...s,
      finishOrder: [2],
      hands: {
        0: [DOG, c('jade', 9)],
        1: [c('jade', 4)],
        2: [],
        3: [c('sword', 7)],
      },
    };
    const afterDogPartnerOut = playCards(sPartnerOut, 0, [DOG.id]);
    expect(afterDogPartnerOut.currentTurn).toBe(3); // 파트너(2) 다음 차례(3) 선공
  });

  it('폭탄 끼어들기 (내 차례 아닐 때) 및 용 트릭 상대 양도', () => {
    let s = setupPlayingState(9);
    const four5 = [c('jade', 5), c('sword', 5), c('pagoda', 5), c('star', 5)];
    s = {
      ...s,
      currentTurn: 0,
      hands: {
        0: [DRAGON, c('jade', 2)],
        1: [c('jade', 14), c('star', 3)],
        2: [c('sword', 4), c('pagoda', 6)],
        3: [...four5, c('jade', 9)],
      },
    };

    // 0번이 용을 냄
    const sAfterDragon = playCards(s, 0, [DRAGON.id]);
    expect(sAfterDragon.currentTurn).toBe(1);

    // 1번 차례지만 3번이 5 포카드 폭탄으로 즉시 끼어들기!
    const afterBomb = playCards(sAfterDragon, 3, four5.map((x) => x.id));
    expect(afterBomb.trick.currentCombo?.type).toBe('bomb_four');
    expect(afterBomb.trick.lastPlayer).toBe(3);
    expect(afterBomb.currentTurn).toBe(0);
    expect(afterBomb.bombsUsedThisRound).toEqual({ our: 0, opp: 1 });

    // 반대로 폭탄 없이 전원 패스하면 용 양도 단계로 진입
    let sDragon = sAfterDragon;
    sDragon = passTurn(sDragon, 1);
    sDragon = passTurn(sDragon, 2);
    sDragon = passTurn(sDragon, 3);
    expect(sDragon.phase).toBe('dragon_gift');
    // 파트너(2)에게 양도 시도하면 에러!
    expect(() => resolveDragonGift(sDragon, 2)).toThrow();
    // 상대(1)에게 양도 성공!
    sDragon = resolveDragonGift(sDragon, 1);
    expect(sDragon.phase).toBe('playing');
    expect(sDragon.wonTricks[1].some((card) => card.special === 'dragon')).toBe(true);
    expect(sDragon.currentTurn).toBe(0);
  });

  it('상대 팀 중 한 명이 이미 완주했을 때 용으로 트릭 승리하면 선택 없이 남은 상대에게 자동 양도된다', () => {
    let s = setupPlayingState(19);
    s = {
      ...s,
      currentTurn: 0,
      finishOrder: [1], // 오른쪽 상대(1)는 이미 완주! 왼쪽 상대(3)만 남음
      hands: {
        0: [DRAGON, c('jade', 2)],
        1: [],
        2: [c('sword', 4), c('pagoda', 6)],
        3: [c('jade', 7), c('star', 8)],
      },
    };

    s = playCards(s, 0, [DRAGON.id]);
    s = passTurn(s, 2);
    s = passTurn(s, 3);

    // 선택 모달(dragon_gift) 없이 즉시 playing 유지 & 남은 상대(3)에게 자동 양도!
    expect(s.phase).toBe('playing');
    expect(s.pendingDragonGift).toBeNull();
    expect(s.wonTricks[3].some((card) => card.special === 'dragon')).toBe(true);
    expect(s.wonTricks[1].some((card) => card.special === 'dragon')).toBe(false);
    expect(s.currentTurn).toBe(0);
  });

  it('원투 승리(200:0) 및 스몰/라지 티츄 보너스·페널티 정산', () => {
    let s = setupPlayingState(10);
    s = declareSmallTichu(s, 0);
    s = declareSmallTichu(s, 1);
    s = {
      ...s,
      currentTurn: 0,
      hands: {
        0: [c('jade', 14)],
        1: [c('jade', 5), c('star', 10)],
        2: [c('sword', 14)],
        3: [c('pagoda', 13), DRAGON],
      },
    };
    // 0번 1등 완주 (스몰 티츄 성공 +100)
    s = playCards(s, 0, [c('jade', 14).id]);
    s = passTurn(s, 1);
    // 2번은 14 위에 못 내므로 패스 → 3번 패스 → 0번 트릭 획득, 다음 선은 1번
    s = passTurn(s, 2);
    s = passTurn(s, 3);
    expect(s.currentTurn).toBe(1);
    // 1번 5 → 2번 A로 2등 완주! 우리 팀 원투(0, 2)!
    s = playCards(s, 1, [c('jade', 5).id]);
    s = playCards(s, 2, [c('sword', 14).id]);

    expect(s.phase).toBe('round_summary');
    expect(s.lastRoundBreakdown?.oneTwoTeam).toBe('our');
    // 우리 팀: 원투 +200 + 0번 스몰 티츄 성공 +100 = +300
    // 상대 팀: 원투 0 + 1번 스몰 티츄 실패 -100 = -100
    expect(s.lastRoundBreakdown?.roundTotal).toEqual({ our: 300, opp: -100 });
    expect(s.scores).toEqual({ our: 300, opp: -100 });
  });

  it('일반 종료 시 꼴찌 손패는 상대팀으로, 꼴찌 획득 트릭은 1등 팀으로 이관된다', () => {
    let s = setupPlayingState(11);
    // 전체 56장의 점수 카드(5*4=20, 10*4=40, K*4=40, 용+25, 봉황-25 = 100점)를 명확하게 분배
    s = {
      ...s,
      finishOrder: [0, 1], // 0번(우리팀) 1등, 1번(상대팀) 2등
      wonTricks: {
        0: [c('jade', 10), c('sword', 10)], // +20 (1등 우리팀)
        1: [c('pagoda', 10), c('star', 10)], // +20 (2등 상대팀)
        2: [c('jade', 13)], // +10 (3등 예정 우리팀)
        3: [c('sword', 13), c('pagoda', 13), DRAGON], // +45 (꼴찌 예정 상대팀 → 1등 우리팀으로 이관!)
      },
      hands: {
        0: [],
        1: [],
        2: [c('star', 13)], // +10 (마지막 3등 완주하며 자기 트릭에 들어감)
        3: [c('jade', 5), c('sword', 5), c('pagoda', 5), c('star', 5), PHOENIX], // 20 - 25 = -5 (꼴찌 손패 → 꼴찌의 상대팀=우리팀으로 이관!)
      },
      currentTurn: 2,
    };

    // 2번이 K를 내며 3등 완주 → 라운드 즉시 종료!
    s = playCards(s, 2, [c('star', 13).id]);
    expect(s.phase).toBe('round_summary');
    // 마지막에 낸 카드(파트너 K 싱글)와 각 플레이어별 획득/남은 패 점수가 복기용으로 보존되어야 함
    expect(s.trick.lastPlayer).toBe(2);
    expect(s.trick.currentCombo?.type).toBe('single');
    expect(s.trick.currentCombo?.mainRank).toBe(13);
    expect(s.lastRoundBreakdown?.finishOrder).toEqual([0, 1, 2, 3]);
    expect(s.lastRoundBreakdown?.seatPoints).toEqual({
      0: { wonTrickPoints: 20, remainingHandPoints: 0 },
      1: { wonTrickPoints: 20, remainingHandPoints: 0 },
      2: { wonTrickPoints: 20, remainingHandPoints: 0 },
      3: { wonTrickPoints: 45, remainingHandPoints: -5 },
    });
    // 우리팀: 0번(+20) + 2번(+10+10) + 3번트릭(+45) + 3번손패(-5) = 80
    // 상대팀: 1번(+20) = 20
    expect(s.lastRoundBreakdown?.cardPoints).toEqual({ our: 80, opp: 20 });
    expect(
      (s.lastRoundBreakdown?.cardPoints.our ?? 0) + (s.lastRoundBreakdown?.cardPoints.opp ?? 0),
    ).toBe(100);
  });

  it('1000점 도달 시 매치 종료, 1000점 동점 시 연장 라운드 진행', () => {
    let s = setupPlayingState(12);
    // 1000 vs 1000 동점이 되는 상황: 기존 our=800, opp=1000 에서 our 원투(+200) → 1000:1000 동점!
    s = {
      ...s,
      scores: { our: 800, opp: 1000 },
      finishOrder: [0],
      currentTurn: 2,
      hands: {
        0: [],
        1: [c('jade', 3)],
        2: [c('star', 14)],
        3: [c('sword', 4)],
      },
    };
    s = playCards(s, 2, [c('star', 14).id]);
    expect(s.scores).toEqual({ our: 1000, opp: 1000 });
    expect(s.phase).toBe('round_summary'); // 동점이므로 매치 종료되지 않음!

    // 반대로 our=850, opp=950 에서 our 원투(+200) → 1050:950 매치 종료!
    let sWin = setupPlayingState(13);
    sWin = {
      ...sWin,
      scores: { our: 850, opp: 950 },
      finishOrder: [0],
      currentTurn: 2,
      hands: {
        0: [],
        1: [c('jade', 3)],
        2: [c('star', 14)],
        3: [c('sword', 4)],
      },
    };
    sWin = playCards(sWin, 2, [c('star', 14).id]);
    expect(sWin.scores).toEqual({ our: 1050, opp: 950 });
    expect(sWin.phase).toBe('match_over');
    expect(sWin.matchWinner).toBe('our');
  });
});
