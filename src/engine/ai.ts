// 공정한 좌석별 AI 의사결정 엔진 (입문 / 보통 / 어려움)
// 핵심 원칙:
// 1. 모든 AI는 오직 공개 정보 + 본인 손패 + 본인이 주고받은 교환 카드만 볼 수 있습니다 (절대 패 훔쳐보기 금지).
// 2. '입문' 난이도라도 기본 티츄 상식(상대에게 좋은 패 안 주기, 파트너 이기는 트릭 방해 금지 등)을 100% 지킵니다.
// 3. 난이도 차이는 카드 카운팅 정밀도, 패 분할 최적화, 티츄 콜 판단, 폭탄 타이밍의 전략 깊이로만 구분합니다.

import {
  detectCombination,
  findAllPlayableBombs,
  generateAllLegalPlays,
  mustFulfillWish,
} from './combos';
import {
  getCardPoints,
  getLeftSeat,
  getOpponents,
  getPartner,
  getRightSeat,
  getTeam,
  sumCardPoints,
} from './deck';
import { canDeclareSmallTichu } from './game';
import type {
  Card,
  Combination,
  Difficulty,
  ExchangeSelection,
  GameState,
  PlayStyle,
  Seat,
  TichuCall,
  TrickState,
} from './types';

/**
 * 성향별(공격적 / 균형 / 수비적) 전략 가중치 테이블
 * - 숙련도(입문/보통/어려움)는 계산 정확도, 성향은 운영 스타일을 독립적으로 제어합니다.
 */
interface StyleProfile {
  /** 라지 티츄 선언 전력 기준선 조정 (음수일수록 과감하게 선언) */
  grandTichuThresholdOffset: number;
  /** 스몰 티츄 선언 전력 기준선 조정 (음수일수록 과감하게 선언) */
  smallTichuThresholdOffset: number;
  /** 스몰 티츄 허용 턴 수 여유 (+0.5 공격, -0.5 수비) */
  smallTichuTurnBonus: number;
  /** 파트너 지원(교환 하이카드·개 전달) 가중치 (양수일수록 수비적 팀 서포트) */
  partnerSupportBias: number;
  /** 후공 패스 기준선 조정 (음수일수록 덜 패스하고 선공권 싸움) */
  passThresholdOffset: number;
  /** 용·봉황·A 같은 최상위 카드 소비 적극성 (양수일수록 과감히 투입) */
  highCardSpendOffset: number;
  /** 선공 시 다장 족보로 빠르게 털어내는 가중치 */
  multiCardLeadBonus: number;
  /** 상대 위험(적은 장수) 견제 보너스 */
  oppDangerDefenseBonus: number;
  /** 폭탄으로 탈취를 노리는 최소 트릭 점수 */
  bombPointThreshold: number;
  /** 폭탄 투하 적극성 가중치 */
  bombUrgencyBonus: number;
}

const STYLE_PROFILES: Record<PlayStyle, StyleProfile> = {
  aggressive: {
    grandTichuThresholdOffset: 0,
    smallTichuThresholdOffset: -5,
    smallTichuTurnBonus: 0.4,
    partnerSupportBias: -6,
    passThresholdOffset: -8,
    highCardSpendOffset: 2,
    multiCardLeadBonus: 3.5,
    oppDangerDefenseBonus: 2,
    bombPointThreshold: 20,
    bombUrgencyBonus: 14,
  },
  balanced: {
    grandTichuThresholdOffset: 0,
    smallTichuThresholdOffset: 0,
    smallTichuTurnBonus: 0,
    partnerSupportBias: 0,
    passThresholdOffset: 0,
    highCardSpendOffset: 0,
    multiCardLeadBonus: 0,
    oppDangerDefenseBonus: 0,
    bombPointThreshold: 35,
    bombUrgencyBonus: 0,
  },
  defensive: {
    grandTichuThresholdOffset: 6,
    smallTichuThresholdOffset: 8,
    smallTichuTurnBonus: -0.5,
    partnerSupportBias: 14,
    passThresholdOffset: 7,
    highCardSpendOffset: -4,
    multiCardLeadBonus: -1.5,
    oppDangerDefenseBonus: 4,
    bombPointThreshold: 48,
    bombUrgencyBonus: -10,
  },
};

/**
 * AI가 합법적으로 열람할 수 있는 공정 정보 뷰 (다른 좌석의 손패는 원천 차단)
 */
export interface AiView {
  seat: Seat;
  difficulty: Difficulty;
  playStyle: PlayStyle;
  myHand: Card[];
  handCounts: Record<Seat, number>;
  tichuCalls: Record<Seat, TichuCall>;
  hasPlayedCard: Record<Seat, boolean>;
  finishOrder: Seat[];
  trick: TrickState;
  activeWish: number | null;
  playedCardsPublic: Card[];
  myExchangeMemory: {
    givenTo: Partial<Record<Seat, Card>>;
    receivedFrom: Partial<Record<Seat, Card>>;
  };
  scores: { our: number; opp: number };
}

/** GameState에서 특정 좌석이 볼 수 있는 공정 정보만 추출합니다. */
export function buildAiView(
  state: GameState,
  seat: Seat,
  overrideDifficulty?: Difficulty,
  overridePlayStyle?: PlayStyle,
): AiView {
  const difficulty: Difficulty =
    overrideDifficulty ?? (seat === 0 ? 'hard' : state.difficulties[seat]);
  const playStyle: PlayStyle =
    overridePlayStyle ?? (seat === 0 ? 'balanced' : state.playStyles?.[seat] ?? 'balanced');

  return {
    seat,
    difficulty,
    playStyle,
    myHand: [...state.hands[seat]],
    handCounts: {
      0: state.hands[0].length,
      1: state.hands[1].length,
      2: state.hands[2].length,
      3: state.hands[3].length,
    },
    tichuCalls: { ...state.tichuCalls },
    hasPlayedCard: { ...state.hasPlayedCard },
    finishOrder: [...state.finishOrder],
    trick: state.trick,
    activeWish: state.activeWish,
    playedCardsPublic: [...state.playedCardsPublic],
    myExchangeMemory: {
      givenTo: { ...state.exchangeMemory[seat].givenTo },
      receivedFrom: { ...state.exchangeMemory[seat].receivedFrom },
    },
    scores: { ...state.scores },
  };
}

// ---------------------------------------------------------------------------
// 내부 유틸리티: 손패 평가 및 카운팅
// ---------------------------------------------------------------------------

/** 랭크별 보유 장수 집계 (일반 카드 2~14) */
function countRanks(cards: Card[]): Map<number, Card[]> {
  const map = new Map<number, Card[]>();
  for (const c of cards) {
    if (c.special !== null) continue;
    const list = map.get(c.rank) ?? [];
    list.push(c);
    map.set(c.rank, list);
  }
  return map;
}

/** 손패 안의 모든 폭탄에 속하는 카드 ID 집합 */
function getBombCardIds(hand: Card[]): Set<string> {
  const bombs = findAllPlayableBombs(hand, null);
  const ids = new Set<string>();
  for (const b of bombs) {
    for (const c of b.cards) ids.add(c.id);
  }
  return ids;
}

/** 손패에서 5장 이상 스트레이트를 형성하는 데 핵심이 되는 카드 ID 집합 추정 */
function getStraightCardIds(hand: Card[]): Set<string> {
  const ids = new Set<string>();
  const byRank = new Map<number, Card>();
  for (const c of hand) {
    if (c.special === 'mahjong') byRank.set(1, c);
    else if (c.special === null && !byRank.has(c.rank)) byRank.set(c.rank, c);
  }

  let run: Card[] = [];
  for (let r = 1; r <= 14; r++) {
    const card = byRank.get(r);
    if (card) {
      run.push(card);
    } else {
      if (run.length >= 5) {
        for (const rc of run) ids.add(rc.id);
      }
      run = [];
    }
  }
  if (run.length >= 5) {
    for (const rc of run) ids.add(rc.id);
  }
  return ids;
}

/**
 * 손패를 비우는 데 대략 몇 턴(그룹 수)이 필요한지 추정하는 휴리스틱
 * 숫자가 작을수록 빨리 나갈 수 있는 좋은 패입니다.
 */
function estimateTurnsToEmpty(hand: Card[]): number {
  if (hand.length === 0) return 0;
  let remaining = [...hand];
  let groups = 0;

  // 1) 폭탄 제거
  const bombs = findAllPlayableBombs(remaining, null);
  const used = new Set<string>();
  for (const b of bombs) {
    if (b.cards.every((c) => !used.has(c.id))) {
      groups++;
      for (const c of b.cards) used.add(c.id);
    }
  }
  remaining = remaining.filter((c) => !used.has(c.id));

  // 2) 긴 스트레이트(5장 이상) 우선 제거
  const byRank = countRanks(remaining);
  const mahjong = remaining.find((c) => c.special === 'mahjong');
  const rankMap = new Map<number, Card>();
  if (mahjong) rankMap.set(1, mahjong);
  for (const [r, list] of byRank.entries()) {
    if (list.length === 1) rankMap.set(r, list[0]); // 싱글턴 위주 스트레이트 구성
  }
  let run: Card[] = [];
  for (let r = 1; r <= 14; r++) {
    const c = rankMap.get(r);
    if (c) run.push(c);
    else {
      if (run.length >= 5) {
        groups++;
        for (const rc of run) used.add(rc.id);
      }
      run = [];
    }
  }
  if (run.length >= 5) {
    groups++;
    for (const rc of run) used.add(rc.id);
  }
  remaining = remaining.filter((c) => !used.has(c.id));

  // 3) 트리플 / 페어 / 싱글 집계
  const remCounts = countRanks(remaining);
  let triples = 0;
  let pairs = 0;
  let singles = 0;

  for (const list of remCounts.values()) {
    if (list.length === 3) triples++;
    else if (list.length === 2) pairs++;
    else if (list.length === 1) singles++;
  }

  // 특수 카드 반영
  const hasPhoenix = remaining.some((c) => c.special === 'phoenix');
  const hasDog = remaining.some((c) => c.special === 'dog');
  const hasDragon = remaining.some((c) => c.special === 'dragon');
  const hasRemMahjong = remaining.some((c) => c.special === 'mahjong');

  // 트리플 + 페어는 풀하우스 1턴으로 합산
  const fullHouses = Math.min(triples, pairs);
  groups += fullHouses;
  triples -= fullHouses;
  pairs -= fullHouses;

  groups += triples + pairs + singles;
  if (hasDragon) groups += 1;
  if (hasRemMahjong) groups += 1;
  if (hasDog) groups += 0.5;
  // 봉황은 싱글/페어/풀하우스 연결로 턴 수를 1턴 가까이 줄여줌
  if (hasPhoenix) groups = Math.max(1, groups - 0.5);

  return groups;
}

/**
 * 8장 또는 14장 손패의 종합 전력 점수 평가 (티츄 선언 판단용)
 */
function evaluateHandPower(hand: Card[]): number {
  let score = 0;
  const bombs = findAllPlayableBombs(hand, null);
  score += bombs.length * 26;

  let aces = 0;
  let kings = 0;
  let hasDragon = false;
  let hasPhoenix = false;
  let hasDog = false;

  for (const c of hand) {
    if (c.special === 'dragon') {
      score += 24;
      hasDragon = true;
    } else if (c.special === 'phoenix') {
      score += 22;
      hasPhoenix = true;
    } else if (c.special === 'dog') {
      hasDog = true;
    } else if (c.special === null) {
      if (c.rank === 14) {
        aces++;
        score += 11;
      } else if (c.rank === 13) {
        kings++;
        score += 5;
      } else if (c.rank === 12) {
        score += 2.5;
      }
    }
  }

  // 용 + 봉황 시너지 보너스
  if (hasDragon && hasPhoenix) score += 10;
  // 다수 A 시너지
  if (aces >= 3) score += 8;
  // 14장 기준 턴 효율성 반영
  if (hand.length >= 14) {
    const turns = estimateTurnsToEmpty(hand);
    score += (7.5 - turns) * 6;
    if (hasDog && score < 55) score -= 4;
    if (kings >= 2 && aces >= 2) score += 4;
  }

  return score;
}

/** 공개된 카드 + 내 패를 바탕으로 현재 라운드에서 아직 안 나온 '최강 싱글 랭크' 계산 (공정 카운팅) */
function getHighestUnseenSingleRank(view: AiView): number {
  const seenIds = new Set<string>([
    ...view.playedCardsPublic.map((c) => c.id),
    ...view.myHand.map((c) => c.id),
  ]);

  if (!seenIds.has('special-dragon')) return 16;

  // 14(A)부터 내려오며 아직 4장 다 나오지 않은 최고 랭크 탐색
  const seenCounts = new Map<number, number>();
  for (const c of [...view.playedCardsPublic, ...view.myHand]) {
    if (c.special === null) {
      seenCounts.set(c.rank, (seenCounts.get(c.rank) ?? 0) + 1);
    }
  }

  for (let r = 14; r >= 2; r--) {
    if ((seenCounts.get(r) ?? 0) < 4) {
      return r;
    }
  }
  return 2;
}

/**
 * 어려움 전용 공정 카운팅: 공개된 카드 + 내 패를 제외하고
 * 다른 플레이어가 만들 수 있는 최강 페어(2장) 또는 트리플(3장) 랭크 계산
 */
function getHighestUnseenMultiRank(view: AiView, neededCount: 2 | 3): number {
  const seenIds = new Set<string>([
    ...view.playedCardsPublic.map((c) => c.id),
    ...view.myHand.map((c) => c.id),
  ]);
  const phoenixUnseen = !seenIds.has('special-phoenix');

  const seenCounts = new Map<number, number>();
  for (const c of [...view.playedCardsPublic, ...view.myHand]) {
    if (c.special === null) {
      seenCounts.set(c.rank, (seenCounts.get(c.rank) ?? 0) + 1);
    }
  }

  for (let r = 14; r >= 2; r--) {
    const unseen = 4 - (seenCounts.get(r) ?? 0);
    if (unseen + (phoenixUnseen ? 1 : 0) >= neededCount) {
      return r;
    }
  }
  return 2;
}

// ---------------------------------------------------------------------------
// 1. 라지 티츄 & 스몰 티츄 선언 의사결정
// ---------------------------------------------------------------------------

/** 8장 선배분 단계: 라지 티츄 선언 여부 결정 (기대값 +EV 기준 정교화) */
export function decideGrandTichu(view: AiView): boolean {
  const partner = getPartner(view.seat);
  // 공통 상식: 파트너가 이미 라지 티츄를 불렀으면 절대 중복 선언하지 않음!
  if (view.tichuCalls[partner] === 'grand') return false;

  const profile = STYLE_PROFILES[view.playStyle];
  const power = evaluateHandPower(view.myHand);
  const hasDragon = view.myHand.some((c) => c.special === 'dragon');
  const hasPhoenix = view.myHand.some((c) => c.special === 'phoenix');
  const hasBomb = findAllPlayableBombs(view.myHand, null).length > 0;
  const aces = view.myHand.filter((c) => c.special === null && c.rank === 14).length;

  if (view.difficulty === 'beginner') {
    // 입문: 기준이 어설퍼 거의 안 부르거나 초강패만 선언
    const threshold = 72 + profile.grandTichuThresholdOffset;
    return power >= threshold && (hasDragon || hasPhoenix) && aces >= 2;
  }
  if (view.difficulty === 'normal') {
    // 보통: 강패로 보이면 다소 과감하게 시도하는 중수 수준
    const threshold = 57 + profile.grandTichuThresholdOffset;
    return (
      power >= threshold &&
      ((hasDragon && hasPhoenix) || (aces >= 2 && (hasDragon || hasPhoenix)) || (hasBomb && aces >= 2))
    );
  }
  // 어려움: 8장만 보고 기대값이 확실히 플러스인 최상급 패에서만 정교하게 라지 티츄 콜!
  const myTeam = getTeam(view.seat);
  const oppTeam = myTeam === 'our' ? 'opp' : 'our';
  const trailingHard = view.scores[oppTeam] - view.scores[myTeam] >= 350;
  const threshold = (trailingHard ? 66 : 71) + profile.grandTichuThresholdOffset;
  const hasPremiumAnchor =
    (hasDragon && hasPhoenix && (aces >= 1 || hasBomb)) ||
    ((hasDragon || hasPhoenix) && (aces >= 3 || (aces >= 2 && hasBomb))) ||
    (hasBomb && aces >= 2);

  return power >= threshold && hasPremiumAnchor;
}

/**
 * 봉황의 -0.5 보정을 제거한 순수 턴 수 계산 (후공 시 봉황 역감점 버그 방지)
 */
function estimateCleanTurns(hand: Card[]): number {
  if (hand.length === 0) return 0;
  const hasPhoenix = hand.some((c) => c.special === 'phoenix');
  return estimateTurnsToEmpty(hand) + (hasPhoenix ? 0.5 : 0);
}

/** 14장 확인 후 첫 카드 내기 전: 스몰 티츄 선언 여부 결정 */
export function decideSmallTichu(
  state: GameState,
  seat: Seat,
  overrideDifficulty?: Difficulty,
  overridePlayStyle?: PlayStyle,
): boolean {
  if (!canDeclareSmallTichu(state, seat)) return false;

  const view = buildAiView(state, seat, overrideDifficulty, overridePlayStyle);
  const profile = STYLE_PROFILES[view.playStyle];
  const partner = getPartner(seat);
  // 공통 상식: 파트너가 이미 라지/스몰 티츄를 선언했으면 절대 중복 선언 금지
  if (view.tichuCalls[partner] !== 'none') return false;

  const power = evaluateHandPower(view.myHand);
  const turns = estimateTurnsToEmpty(view.myHand);
  const hasBomb = findAllPlayableBombs(view.myHand, null).length > 0;
  const hasDragon = view.myHand.some((c) => c.special === 'dragon');
  const hasPhoenix = view.myHand.some((c) => c.special === 'phoenix');
  const aces = view.myHand.filter((c) => c.special === null && c.rank === 14).length;
  const hasTopControl = hasDragon || hasPhoenix || aces >= 2;

  if (view.difficulty === 'beginner') {
    return (
      power >= 78 + profile.smallTichuThresholdOffset &&
      turns <= 5.5 + profile.smallTichuTurnBonus &&
      hasTopControl
    );
  }
  if (view.difficulty === 'normal') {
    // 보통: 적당히 좋은 패면 스몰 티츄 시도 (공격 성향도 무리한 턴 수 자폭은 제한)
    return (
      (power >= 63 + profile.smallTichuThresholdOffset &&
        turns <= 5.9 + profile.smallTichuTurnBonus &&
        hasTopControl) ||
      (hasBomb &&
        power >= 59 + profile.smallTichuThresholdOffset &&
        turns <= 6.2 + profile.smallTichuTurnBonus)
    );
  }
  // 어려움: 14장 턴 구조 + 최상위 컨트롤 + 상대 티츄 여부를 정밀 계산 (+EV 62~68% 목표)
  const myTeam = getTeam(seat);
  const oppTeam = myTeam === 'our' ? 'opp' : 'our';
  const oppCalled = getOpponents(seat).some((opp) => view.tichuCalls[opp] !== 'none');
  const urgencyBonus =
    view.scores[oppTeam] >= 850 && view.scores[myTeam] < view.scores[oppTeam] ? 4 : 0;
  const strongControlCount = (hasDragon ? 1 : 0) + (hasPhoenix ? 1 : 0) + (hasBomb ? 1 : 0) + Math.min(2, aces);
  const effectivePower = power + urgencyBonus - (oppCalled ? 6 : 0);

  return (
    (effectivePower >= 61 + profile.smallTichuThresholdOffset &&
      turns <= 6.0 + profile.smallTichuTurnBonus &&
      strongControlCount >= 2) ||
    (hasBomb &&
      effectivePower >= 57 + profile.smallTichuThresholdOffset &&
      turns <= 6.4 + profile.smallTichuTurnBonus)
  );
}

// ---------------------------------------------------------------------------
// 2. 3장 교환 의사결정 (모든 난이도에서 기본 상식 100% 보장)
// ---------------------------------------------------------------------------

/**
 * 좌석별 3장 교환 선택
 * 공통 상식 가드레일:
 * - 상대 팀에게 용·봉황·A·폭탄 조각을 절대 넘기지 않습니다(어쩔 수 없는 극단적 예외 제외).
 * - 파트너가 라지 티츄를 불렀으면 무조건 최고 전력 카드를 밀어줍니다.
 */
export function decideExchange(view: AiView): ExchangeSelection {
  const hand = [...view.myHand];
  const partner = getPartner(view.seat);
  const partnerCalledGrand = view.tichuCalls[partner] === 'grand';
  const iCalledGrand = view.tichuCalls[view.seat] === 'grand';

  const bombIds = getBombCardIds(hand);
  const straightIds = getStraightCardIds(hand);
  const rankCounts = countRanks(hand);

  /** 상대에게 줄 카드로서의 '안전성 점수' (높을수록 상대에게 주기 좋은 카드) */
  const scoreForOpponent = (card: Card): number => {
    let score = 0;

    // 절대 금지급 가드레일 (입문~어려움 공통!)
    if (card.special === 'dragon') return -10000;
    if (card.special === 'phoenix') return -9500;
    if (bombIds.has(card.id)) return -8000;
    if (card.special === null && card.rank === 14) return -5000;
    if (card.special === 'dog') return -3500;
    if (card.special === 'mahjong') return -2500;
    if (card.special === null && card.rank === 13) return -2200;

    // 낮은 숫자일수록 상대에게 주기 안전함 (2~9 선호)
    score += (15 - card.rank) * 14;

    // 점수 카드(5, 10, K)는 가급적 상대에게 주지 않음 (단, Q/J 같은 고랭크 카드를 대신 넘기는 역효과가 나지 않게 절제!)
    const pts = getCardPoints(card);
    if (pts > 0) {
      score -= view.difficulty === 'hard' ? pts * 3 : view.difficulty === 'normal' ? pts * 2 : pts;
    }

    // 내 조합(페어/트리플/스트레이트)을 깨는 카드는 피함 (난이도별 정밀도 차등, 저랭크 우선 원칙 유지!)
    const count = rankCounts.get(card.rank)?.length ?? 1;
    if (count === 1) {
      score += view.difficulty === 'hard' ? 24 : view.difficulty === 'normal' ? 12 : 4;
    } else if (count === 2) {
      score -= view.difficulty === 'hard' ? 20 : view.difficulty === 'normal' ? 10 : 3;
    } else if (count === 3) {
      score -= view.difficulty === 'hard' ? 45 : view.difficulty === 'normal' ? 22 : 10;
    }

    if (view.difficulty === 'hard' && straightIds.has(card.id)) {
      score -= 22;
    } else if (view.difficulty === 'normal' && straightIds.has(card.id)) {
      score -= 8;
    }

    return score;
  };

  /** 파트너에게 줄 카드로서의 '유용성 점수' (높을수록 파트너에게 주기 좋은 카드) */
  const scoreForPartner = (card: Card): number => {
    // 내가 라지 티츄를 불렀으면 내 최강 패는 유지하고 무난한 중위/보조 카드 전달
    if (iCalledGrand) {
      if (card.special === 'dragon' || card.special === 'phoenix' || bombIds.has(card.id)) {
        return -5000;
      }
      if (card.special === 'dog') return 40;
      if (card.special === null) {
        const cnt = rankCounts.get(card.rank)?.length ?? 1;
        return (cnt === 1 ? 30 : 0) + card.rank * 3;
      }
      return 10;
    }

    // 파트너가 라지 티츄 선언 시 → 최강 카드 전폭 지원! (공통 상식)
    if (partnerCalledGrand) {
      if (card.special === 'dragon') return 1000;
      if (card.special === 'phoenix') return 950;
      if (card.special === 'dog') return 820;
      if (card.special === null && card.rank === 14) return 880;
      if (card.special === null && card.rank === 13) return 700;
      if (card.special === 'mahjong') return 600;
      return card.rank * 35;
    }

    // 일반 상황: 파트너에게 개(Dog)나 A/K/Q 같은 든든한 카드 전달 (폭탄은 안 깸)
    // 성향 반영: 수비적은 파트너 지원 비중↑, 공격적은 본인 최강 패 보유 비중↑
    const profile = STYLE_PROFILES[view.playStyle];
    let score = 0;
    if (bombIds.has(card.id)) return -3000;
    if (card.special === 'dog') {
      // 개는 파트너에게 넘길 때 가장 가치가 높은 전략 카드 (어려움은 A/K를 아끼고 개를 최우선 전달!)
      return (view.difficulty === 'hard' ? 235 : 165) + profile.partnerSupportBias;
    }
    if (card.special === 'dragon') {
      // 일반 라운드에서는 내 핵심 컨트롤인 용을 함부로 넘기지 않음
      return 85 + profile.partnerSupportBias;
    }
    if (card.special === 'phoenix') {
      return 80 + profile.partnerSupportBias;
    }
    if (card.special === 'mahjong') return 75;

    // 일반 카드: 높은 랭크 선호 (난이도별 정밀도 차등 — 입문은 단순 중상위, 어려움은 고립 하이카드 최적화)
    score += card.rank * (view.difficulty === 'beginner' ? 7 : 13);
    if (card.rank === 14 && view.playStyle === 'aggressive') {
      score -= 8;
    } else if (card.rank >= 13 && view.playStyle === 'defensive') {
      score += 12;
    }
    const cnt = rankCounts.get(card.rank)?.length ?? 1;
    if (view.difficulty !== 'beginner' && cnt === 1 && card.rank >= 11) {
      score += 40;
    } else if (cnt >= 2) {
      score -= view.difficulty === 'hard' ? 36 : view.difficulty === 'normal' ? 18 : 6;
    }
    if (view.difficulty === 'hard' && straightIds.has(card.id)) {
      score -= 40;
    } else if (view.difficulty === 'normal' && straightIds.has(card.id)) {
      score -= 12;
    }
    return score;
  };

  // 1) 파트너에게 줄 카드 1장 선택
  const sortedForPartner = [...hand].sort((a, b) => scoreForPartner(b) - scoreForPartner(a));
  const toPartner = sortedForPartner[0];

  // 2) 남은 13장 중에서 상대 2명에게 줄 가장 안전한 카드 2장 선택
  const remaining = hand.filter((c) => c.id !== toPartner.id);
  const sortedForOpp = [...remaining].sort((a, b) => scoreForOpponent(b) - scoreForOpponent(a));

  const oppCard1 = sortedForOpp[0];
  const oppCard2 = sortedForOpp[1];

  // 어려움 난이도: 2장 중 약간이라도 더 약한(덜 위험한) 카드를 라지 티츄 부른 상대 쪽으로 배치
  const leftSeat = getLeftSeat(view.seat);
  const rightSeat = getRightSeat(view.seat);
  if (
    view.difficulty === 'hard' &&
    view.tichuCalls[rightSeat] === 'grand' &&
    view.tichuCalls[leftSeat] !== 'grand'
  ) {
    return { toLeft: oppCard2, toPartner, toRight: oppCard1 };
  }

  return { toLeft: oppCard1, toPartner, toRight: oppCard2 };
}

// ---------------------------------------------------------------------------
// 3. 본 게임 트릭 플레이 & 패스 의사결정
// ---------------------------------------------------------------------------

export interface AiTurnDecision {
  action: 'play' | 'pass';
  cardIds?: string[];
  wishRank?: number | null;
}

/** 플레이어가 내 차례일 때 낼 조합 또는 패스를 결정합니다. */
export function decideTurnAction(view: AiView): AiTurnDecision {
  const { trick, myHand, activeWish, seat } = view;
  const partner = getPartner(seat);
  const opponents = getOpponents(seat);

  const wishObligated = mustFulfillWish(myHand, trick.currentCombo, activeWish);
  const legalPlays = generateAllLegalPlays(
    myHand,
    trick.currentCombo,
    wishObligated ? activeWish : null,
  );

  // 낼 수 있는 합법 조합이 없으면 패스 (선공일 땐 절대 비어 있지 않음)
  if (legalPlays.length === 0) {
    return { action: 'pass' };
  }

  // 1) 즉시 완주(손패 0장)할 수 있는 조합이 있다면 최우선 확인!
  const finishingPlay = legalPlays.find((p) => p.cards.length === myHand.length);
  if (finishingPlay) {
    // 단, 개가 마지막 카드라도 합법이면 바로 완주!
    const wish = finishingPlay.cards.some((c) => c.special === 'mahjong')
      ? decideWishRank(view, finishingPlay)
      : undefined;
    return { action: 'play', cardIds: finishingPlay.cards.map((c) => c.id), wishRank: wish };
  }

  // 2) 선공 (테이블이 비어 있음)
  if (trick.currentCombo === null) {
    const chosen = chooseLeadCombo(view, legalPlays);
    const wish = chosen.cards.some((c) => c.special === 'mahjong')
      ? decideWishRank(view, chosen)
      : undefined;
    return { action: 'play', cardIds: chosen.cards.map((c) => c.id), wishRank: wish };
  }

  // 3) 후공 (테이블에 족보가 있음) — 패스 vs 응수 결정
  const canPass = !wishObligated;
  const partnerIsWinning = trick.lastPlayer === partner;
  const partnerActive = view.handCounts[partner] > 0;
  const partnerCalledTichu = view.tichuCalls[partner] !== 'none';
  const iCalledTichu = view.tichuCalls[seat] !== 'none';
  const anyOppDangerous = opponents.some(
    (opp) =>
      (view.handCounts[opp] > 0 &&
        view.handCounts[opp] <= (view.difficulty === 'hard' ? 3 : 2)) ||
      (view.difficulty === 'hard' && view.tichuCalls[opp] !== 'none' && view.handCounts[opp] > 0),
  );
  const trickPoints = sumCardPoints(trick.pile);

  // 공통 상식 가드레일: 파트너가 이기고 있으면 원칙적으로 방해하지 않고 패스!
  if (partnerIsWinning && canPass) {
    const partnerCards = view.handCounts[partner];
    const currentMain = trick.currentCombo.mainRank;
    const isPartnerAlreadyOut = !partnerActive;
    const isStrongPartnerPlay =
      trick.currentCombo.isBomb ||
      currentMain >= 12 ||
      trick.currentCombo.length >= (view.difficulty === 'hard' ? 3 : 4) ||
      partnerCalledTichu ||
      partnerCards <= (view.difficulty === 'hard' ? 3 : 2) ||
      isPartnerAlreadyOut;

    // 내가 티츄를 선언했거나 내 손패가 매우 적어(≤ 2장) 당장 끝낼 각이 아니면 파트너에게 양보!
    if (isStrongPartnerPlay && !iCalledTichu && myHand.length > 2) {
      return { action: 'pass' };
    }
    if (view.difficulty === 'hard' && partnerCalledTichu && !iCalledTichu && myHand.length > 1) {
      return { action: 'pass' };
    }
    const baseYield = view.difficulty === 'hard' ? 10 : 11;
    const yieldRank =
      view.playStyle === 'defensive'
        ? baseYield - 2
        : view.playStyle === 'aggressive'
          ? baseYield + 1
          : baseYield;
    if (!iCalledTichu && currentMain >= yieldRank) {
      return { action: 'pass' };
    }
  }

  // 원투 추격(파트너 1등) 또는 원투 방어(상대 1등) — 어려움 전용 후반 집중 모드(≤4장)
  const firstFinisher = view.finishOrder.length === 1 ? view.finishOrder[0] : null;
  const partnerFinishedFirst = firstFinisher === partner;
  const oppFinishedFirst = firstFinisher !== null && firstFinisher !== partner && firstFinisher !== seat;
  const hardOneTwoUrgency =
    view.difficulty === 'hard' && myHand.length <= 4 && (partnerFinishedFirst || oppFinishedFirst);

  // 후보 조합별 점수 산출 (어려움만 공정 카드 카운팅 적용, 보통은 기본 가정)
  const bombIds = getBombCardIds(myHand);
  const highestUnseen =
    view.difficulty === 'hard' ? getHighestUnseenSingleRank(view) : 16;
  const highestUnseenPair =
    view.difficulty === 'hard' ? getHighestUnseenMultiRank(view, 2) : 14;
  const highestUnseenTriple =
    view.difficulty === 'hard' ? getHighestUnseenMultiRank(view, 3) : 14;

  let bestCombo: Combination | null = null;
  let bestScore = -Infinity;

  for (const combo of legalPlays) {
    const score = scoreFollowCombo(
      view,
      combo,
      bombIds,
      highestUnseen,
      highestUnseenPair,
      highestUnseenTriple,
      trickPoints,
      partnerIsWinning,
      anyOppDangerous,
      iCalledTichu,
      hardOneTwoUrgency,
    );
    if (score > bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  // 패스 기준선 비교: 난이도별 점수 스케일에 맞춘 깔끔한 기준선(어려움 2 / 보통 4 / 입문 10) + 성향 편차 안정화!
  const profile = STYLE_PROFILES[view.playStyle];
  const basePassThreshold =
    partnerIsWinning
      ? iCalledTichu
        ? 4
        : 26
      : hardOneTwoUrgency
        ? -26
        : anyOppDangerous
          ? -24
          : trickPoints >= 15
            ? -16
            : view.difficulty === 'hard'
              ? 2
              : view.difficulty === 'normal'
                ? 4
                : 10;
  const stylePassScale = view.difficulty === 'hard' ? 1.0 : 0.45;
  const scaledStylePass = Math.round(profile.passThresholdOffset * stylePassScale);
  const effectiveStylePassOffset =
    anyOppDangerous || trickPoints >= 15 || hardOneTwoUrgency
      ? Math.min(0, scaledStylePass)
      : scaledStylePass;
  const passThreshold = basePassThreshold + effectiveStylePassOffset;

  if (!bestCombo || (canPass && bestScore < passThreshold)) {
    return { action: 'pass' };
  }

  const wish = bestCombo.cards.some((c) => c.special === 'mahjong')
    ? decideWishRank(view, bestCombo)
    : undefined;
  return { action: 'play', cardIds: bestCombo.cards.map((c) => c.id), wishRank: wish };
}

/** 선공 조합 선택 로직 */
function chooseLeadCombo(view: AiView, legalPlays: Combination[]): Combination {
  const { myHand, seat, difficulty, playStyle } = view;
  const profile = STYLE_PROFILES[playStyle];
  const partner = getPartner(seat);
  const opponents = getOpponents(seat);
  const partnerCards = view.handCounts[partner];
  const partnerCalledTichu = view.tichuCalls[partner] !== 'none';
  const iCalledTichu = view.tichuCalls[seat] !== 'none';
  const bombIds = getBombCardIds(myHand);
  const highestUnseen =
    difficulty === 'hard' ? getHighestUnseenSingleRank(view) : 16;
  const highestUnseenPair =
    difficulty === 'hard' ? getHighestUnseenMultiRank(view, 2) : 14;
  const highestUnseenTriple =
    difficulty === 'hard' ? getHighestUnseenMultiRank(view, 3) : 14;

  // 파트너 지원: 개(Dog) 활용 판단 (성향 편차 뚜렷하게: 수비적은 파트너 적극 선 양보, 공격적은 직접 주도권)
  const dogCombo = legalPlays.find((p) => p.type === 'dog');
  const dogPowerLimit = playStyle === 'defensive' ? 72 : playStyle === 'aggressive' ? 20 : 48;
  if (dogCombo && partnerCards > 0 && !iCalledTichu) {
    if (
      partnerCalledTichu ||
      partnerCards <= (playStyle === 'defensive' ? 6 : playStyle === 'aggressive' ? 2 : 3) ||
      (myHand.length >= 6 && evaluateHandPower(myHand) < dogPowerLimit)
    ) {
      return dogCombo;
    }
  }

  // 상대가 1장 또는 2장 남았는지 확인 (어려움 전용 정밀 봉쇄)
  const oppOnOneCard = opponents.some((opp) => view.handCounts[opp] === 1);

  // 파트너가 1장 남았고 상대 1장 위협이 없을 때 개(Dog) 우선 지원
  if (
    difficulty === 'hard' &&
    partnerCards === 1 &&
    !oppOnOneCard &&
    !iCalledTichu &&
    myHand.length > 2 &&
    dogCombo
  ) {
    return dogCombo;
  }

  const turnsBefore = estimateCleanTurns(myHand);
  let best = legalPlays[0];
  let bestScore = -Infinity;

  for (const combo of legalPlays) {
    let score = 0;

    // 폭탄으로 선공은 손패가 2턴 이내로 끝날 때만 권장
    if (combo.isBomb) {
      score -= myHand.length - combo.length <= 2 ? -15 : 85;
    }

    // 개 카드는 파트너가 나갔을 땐 피함
    if (combo.type === 'dog') {
      score += partnerCards === 0 ? -90 : partnerCards < myHand.length ? 22 : -15;
    }

    // 폭탄 조각을 깨는 일반 플레이는 절대 억제 (다장 족보 보너스에 밀려 폭탄을 깨지 않도록 -240 적용!)
    if (!combo.isBomb && combo.cards.some((c) => bombIds.has(c.id))) {
      score -= 240;
    }

    // 다장 족보 선호: 명확한 3단계 단조 격차 (입문 2.2 ≪ 보통 3.5 ≪ 어려움 7.5) + 성향 편차!
    // (입문 최대 2.9 < 보통 최소 3.25, 보통 최대 4.05 < 어려움 최소 6.0 으로 역전 및 보통·수비 붕괴 원천 차단)
    const baseMultiWeight = difficulty === 'hard' ? 7.5 : difficulty === 'normal' ? 3.5 : 2.2;
    const styleMultiScale = difficulty === 'hard' ? 1.0 : difficulty === 'normal' ? 0.15 : 0.15;
    const isSafeMultiForStyle =
      combo.length >= 2 && !combo.isBomb && combo.phoenixAsRank === null && combo.mainRank <= 11;
    const rawStyleMulti = isSafeMultiForStyle
      ? profile.multiCardLeadBonus
      : Math.min(0, profile.multiCardLeadBonus);
    const effectiveMultiWeight = Math.max(1.5, baseMultiWeight + rawStyleMulti * styleMultiScale);
    score += combo.length * effectiveMultiWeight;

    // 남은 패 구조 평가 (입문: 없음 / 보통: 가벼운 턴 수 1.0 / 어려움: 검증된 골디락스 턴 수 4.5!)
    const remIds = new Set(combo.cards.map((c) => c.id));
    const remHand = myHand.filter((c) => !remIds.has(c.id));
    const turnsAfter = estimateCleanTurns(remHand);
    const lateGame = myHand.length <= 4 || iCalledTichu || turnsBefore <= 2.5;
    if (difficulty === 'hard') {
      score += (turnsBefore - turnsAfter) * 4.5;
    } else if (difficulty === 'normal') {
      score += (turnsBefore - turnsAfter) * 1.0;
    }

    // 어려움 전용 핵심 1: 2턴 확정 승리(보스 선공 → 남은 패 1조합 원턴 피니시) 탐색!
    if (difficulty === 'hard' && remHand.length > 0 && remHand.length <= 6) {
      const remIsSingleCombo = detectCombination(remHand, null) !== null;
      if (remIsSingleCombo) {
        const isGuaranteedBoss =
          combo.isBomb ||
          (combo.type === 'single' && combo.mainRank >= highestUnseen) ||
          (combo.type === 'pair' && combo.mainRank >= highestUnseenPair) ||
          (combo.type === 'triple' && combo.mainRank >= highestUnseenTriple);
        if (isGuaranteedBoss) {
          score += 170;
        }
      }
    }

    // 어려움 전용 핵심 2: 상대 1장 봉쇄 (다장 선공 우대)
    if (oppOnOneCard && difficulty === 'hard' && combo.length >= 2 && !combo.isBomb) {
      score += 50;
    }

    // 선공에서는 낮은~중간 랭크부터 처리하고, 최강 카드(용·봉황·A)는 아껴둠
    if (combo.type === 'single') {
      if (combo.cards[0].special === 'dragon') {
        score += lateGame ? 18 : -48;
      } else if (combo.cards[0].special === 'phoenix') {
        score += lateGame ? 5 : -42; // 봉황은 후공 +0.5나 와일드카드가 훨씬 강함
      } else if (combo.cards[0].special === 'mahjong') {
        score += 22; // 참새는 초반에 내고 소원으로 상대 흔들기 유리
      } else {
        score += (14 - combo.mainRank) * (lateGame ? 0.5 : 2.6);
      }

      // 상대가 1장 남았는데 낮은 싱글을 내면 상대에게 승리를 헌납! (어려움 전용 정밀 차단)
      if (oppOnOneCard && difficulty === 'hard') {
        if (combo.mainRank < highestUnseen && combo.mainRank < 14) {
          score -= 85 + Math.max(0, profile.oppDangerDefenseBonus);
        } else {
          score += 32;
        }
      }
    } else if (!combo.isBomb) {
      // 페어/트리플/풀하우스/스트레이트는 낮은 조합부터 털어내기
      score += (14 - combo.mainRank) * 2.2;
      // 봉황을 굳이 약한 페어에 낭비하지 않도록 조절
      if (combo.phoenixAsRank !== null && combo.length <= 2 && myHand.length > 5) {
        score -= 22;
      }
      // 어려움: 초반에 보스 페어/트리플은 아끼고 낮은 조합부터 정리
      if (
        difficulty === 'hard' &&
        !lateGame &&
        ((combo.type === 'pair' && combo.mainRank >= highestUnseenPair) ||
          (combo.type === 'triple' && combo.mainRank >= highestUnseenTriple))
      ) {
        score -= 14;
      }
    }

    // 어려움: 내가 2턴 안에 끝낼 각이면 보스 카드 선공 우대
    if (
      difficulty === 'hard' &&
      myHand.length <= 6 &&
      combo.type === 'single' &&
      combo.mainRank >= highestUnseen &&
      turnsBefore <= 2.5
    ) {
      score += 38;
    }

    if (score > bestScore) {
      bestScore = score;
      best = combo;
    }
  }

  return best;
}

/** 후공 조합 점수 산출 */
function scoreFollowCombo(
  view: AiView,
  combo: Combination,
  bombIds: Set<string>,
  highestUnseen: number,
  highestUnseenPair: number,
  highestUnseenTriple: number,
  trickPoints: number,
  partnerIsWinning: boolean,
  anyOppDangerous: boolean,
  iCalledTichu: boolean,
  hardOneTwoUrgency: boolean,
): number {
  const { myHand, difficulty, playStyle } = view;
  const profile = STYLE_PROFILES[playStyle];
  const current = view.trick.currentCombo!;
  let score = 15;

  // 1) 폭탄 사용 평가 (성향별 폭탄 기준점 반영)
  if (combo.isBomb) {
    if (partnerIsWinning) return -200; // 파트너에게는 절대 폭탄 금지
    const bigPoints = trickPoints >= profile.bombPointThreshold || current.mainRank === 16;
    const stopOppWin = anyOppDangerous || hardOneTwoUrgency;
    const iAlmostOut = myHand.length - combo.length <= 2;

    if (iAlmostOut) return 105;
    if (stopOppWin || bigPoints) {
      return (difficulty === 'beginner' ? 20 : 48) + profile.bombUrgencyBonus;
    }
    return -55 + Math.round(profile.bombUrgencyBonus * 0.4); // 의미 없는 폭탄 낭비 방지
  }

  // 2) 폭탄 조각을 쪼개서 일반 플레이하는 것 절대 억제
  if (combo.cards.some((c) => bombIds.has(c.id))) {
    score -= 240;
  }

  // 3) 패 손실 최소화: 어려움은 최적 템포(0.90), 보통(0.70), 입문(0.45)
  const overpay = combo.mainRank - current.mainRank;
  const overpayWeight = difficulty === 'hard' ? 0.9 : difficulty === 'normal' ? 0.7 : 0.45;
  score -= overpay * overpayWeight;

  // 4) 남은 패 구조 효율 평가 (검증된 골디락스 스케일: 템포 유지 + 스트레이트 파괴 방지!)
  const remIds = new Set(combo.cards.map((c) => c.id));
  const remHand = myHand.filter((c) => !remIds.has(c.id));
  const turnsBefore = estimateCleanTurns(myHand);
  const turnsAfter = estimateCleanTurns(remHand);
  const turnDelta = turnsBefore - turnsAfter;

  if (difficulty === 'hard') {
    score += turnDelta * 4.0;
    if (turnDelta <= -2) {
      // 스트레이트/풀하우스 대파괴만 추가 차단
      score += turnDelta * 8;
    }
  } else if (difficulty === 'normal') {
    score += turnDelta * 0.5;
  }

  // 공격 성향: 후반(≤5장) 템포 장악 보너스
  if (playStyle === 'aggressive' && !partnerIsWinning && myHand.length <= 5) {
    score += 7;
  }

  // 수비 성향: 0점 중립 트릭에서 K/A 같은 최상위 카드 소모를 아껴 후반·점수 트릭에 집중 (봉황으로 A를 잡는 황금 효율은 예외!)
  const isPhoenixOverHigh =
    combo.type === 'single' && combo.cards[0].special === 'phoenix' && current.mainRank >= 13;
  if (
    playStyle === 'defensive' &&
    !isPhoenixOverHigh &&
    !anyOppDangerous &&
    !hardOneTwoUrgency &&
    trickPoints < 10 &&
    combo.mainRank >= 13 &&
    myHand.length > 4
  ) {
    score -= difficulty === 'hard' ? 7 : 5;
  }

  // 어려움 전용: 이 후공으로 보스 선을 따오면 다음 1턴에 즉시 완주 가능한 경우 최우선!
  if (difficulty === 'hard' && remHand.length > 0 && remHand.length <= 6) {
    if (detectCombination(remHand, null) !== null) {
      const isBossFollow =
        (combo.type === 'single' && combo.mainRank >= highestUnseen) ||
        (combo.type === 'pair' && combo.mainRank >= highestUnseenPair) ||
        (combo.type === 'triple' && combo.mainRank >= highestUnseenTriple);
      if (isBossFollow) {
        score += 145;
      }
    }
  }

  // 5) 특수 카드(용·봉황) 및 하이카드 점수 가치 정밀 제어!
  const isDragonPlay = combo.type === 'single' && combo.cards[0].special === 'dragon';
  if (isDragonPlay) {
    if (difficulty === 'hard') {
      // 어려움 전용 핵심 마스터 전략:
      // - 테이블에 봉황(-25)이 깔려 있으면 용(+25)+봉황(-25)=0점 상쇄 + 무료 선 탈취 → 최상급 한 수!
      // - 상대 A(14) 이상이나 위험 상황·후반(≤4장)에서는 용으로 확실히 선을 탈취!
      // - 단, 아직 낮은 카드(<14) 위에 이미 25점+가 쌓였을 때만 성급한 용 양도를 자제!
      if (trickPoints <= -10) {
        score += 42;
      } else if (
        current.mainRank >= 14 ||
        anyOppDangerous ||
        hardOneTwoUrgency ||
        iCalledTichu ||
        myHand.length <= 4
      ) {
        score += 26 + Math.round(profile.highCardSpendOffset * 0.8);
      } else if (trickPoints >= 25) {
        score -= 18;
      } else {
        score -= 30 - profile.highCardSpendOffset;
      }
    } else {
      // 입문/보통: 트릭 점수 양도 손익까지 정밀 계산하지 않고 일반적인 감각으로 용 사용
      if (
        current.mainRank >= 14 ||
        anyOppDangerous ||
        iCalledTichu ||
        myHand.length <= 4
      ) {
        score += 24 + Math.round(profile.highCardSpendOffset * 0.8);
      } else if (trickPoints >= 15) {
        score += 8;
      } else {
        score -= 30 - profile.highCardSpendOffset;
      }
    }
  }

  // 어려움 전용: 테이블에 봉황(-25)이 들어있어 총점이 마이너스(-15 이하)인 트릭은 일반 카드로 억지로 먹지 않음!
  if (
    difficulty === 'hard' &&
    !isDragonPlay &&
    trickPoints <= -15 &&
    !anyOppDangerous &&
    !hardOneTwoUrgency &&
    !iCalledTichu &&
    myHand.length > 3
  ) {
    score -= 22;
  }

  if (combo.cards.some((c) => c.special === 'phoenix')) {
    if (combo.type === 'single') {
      // A(14) 위에 봉황(+0.5 → 14.5)은 최고의 효율!
      if (current.mainRank >= 13) score += 26 + Math.round(profile.highCardSpendOffset * 0.5);
      else if (current.mainRank <= 8 && myHand.length > 5 && !anyOppDangerous && !hardOneTwoUrgency) {
        score -= 28 - profile.highCardSpendOffset;
      }
    } else if (combo.length === 2 && current.mainRank <= 9 && myHand.length > 6) {
      score -= 18;
    }
  } else if (combo.mainRank >= 13 && !anyOppDangerous && !hardOneTwoUrgency && trickPoints < 15) {
    // 수비적 성향은 평범한 0점 트릭에서 K·A 소비를 아낌, 공격적은 적극 투입
    score += Math.round(profile.highCardSpendOffset * 0.7);
  }

  // 6) 점수 트릭 / 위험한 상대 견제 / 원투 공방 보너스
  if (anyOppDangerous || hardOneTwoUrgency) {
    score += (difficulty === 'hard' ? 34 : difficulty === 'normal' ? 14 : 8) + profile.oppDangerDefenseBonus;
    // 어려움: 상대가 위험하거나 원투 공방일 땐 보스 카드로 확실히 선을 끊어옴
    if (
      difficulty === 'hard' &&
      ((combo.type === 'single' && combo.mainRank >= highestUnseen) ||
        (combo.type === 'pair' && combo.mainRank >= highestUnseenPair) ||
        (combo.type === 'triple' && combo.mainRank >= highestUnseenTriple))
    ) {
      score += 32;
    }
  }
  if (trickPoints >= 15 && !(difficulty === 'hard' && isDragonPlay)) {
    // 어려움은 용이 아닌 카드로 고득점 트릭(15점+/25점+)을 정밀하게 사냥!
    const hardPointBonus = difficulty === 'hard' ? (trickPoints >= 25 ? 26 : 16) : 0;
    const normalPointBonus = difficulty === 'normal' ? 5 : 0;
    score += normalPointBonus + hardPointBonus + (playStyle === 'defensive' ? 5 : playStyle === 'aggressive' ? 4 : 0);
  }

  // 7) 내가 티츄를 불렀으면 적극적으로 선을 쟁취
  if (iCalledTichu) {
    score += 24;
  }

  // 8) 파트너가 이미 이기고 있으면 감점
  if (partnerIsWinning) {
    score -= 34;
  }

  return score;
}

// ---------------------------------------------------------------------------
// 4. 내 차례가 아닐 때 AI 폭탄 끼어들기 판단
// ---------------------------------------------------------------------------

/**
 * 다른 플레이어가 카드를 낸 직후, AI가 폭탄으로 끼어들지 결정합니다.
 * 반환값: 끼어들 폭탄 Combination, 아니면 null
 */
export function decideAiBombInterrupt(view: AiView): Combination | null {
  const { trick, myHand, seat, difficulty, playStyle } = view;
  const profile = STYLE_PROFILES[playStyle];
  // 입문 난이도는 비차례 폭탄 끼어들기를 하지 않음 (자기 차례에만 폭탄 사용 → 초보 체감 확실!)
  if (difficulty === 'beginner') return null;
  if (!trick.currentCombo || trick.currentCombo.type === 'dog') return null;
  if (trick.lastPlayer === null || trick.lastPlayer === seat) return null;

  const partner = getPartner(seat);
  // 공통 상식: 파트너가 낸 패에는 절대 폭탄으로 끼어들지 않음!
  if (trick.lastPlayer === partner) return null;

  const playableBombs = findAllPlayableBombs(myHand, trick.currentCombo);
  if (playableBombs.length === 0) return null;

  const weakestBomb = playableBombs[0];
  const lastPlayerCards = view.handCounts[trick.lastPlayer];
  const lastPlayerCalledTichu = view.tichuCalls[trick.lastPlayer] !== 'none';
  const trickPoints = sumCardPoints(trick.pile);
  const wonWithDragon =
    trick.currentCombo.type === 'single' &&
    trick.currentCombo.cards[0].special === 'dragon';

  // 1) 이 폭탄으로 내가 즉시 완주하거나 1장만 남거나(어려움: 남은 패가 1조합 원턴 피니시일 때!) 즉시 투하!
  const remAfterBomb = myHand.filter((c) => !weakestBomb.cards.some((bc) => bc.id === c.id));
  if (
    remAfterBomb.length <= 1 ||
    (difficulty === 'hard' && remAfterBomb.length <= 6 && detectCombination(remAfterBomb, null) !== null)
  ) {
    return weakestBomb;
  }

  // 보통: 기본적인 긴급 방어만 수행 (상대 1장 또는 용 탈취 또는 성향별 고득점 트릭)
  if (difficulty === 'normal') {
    if (playStyle === 'aggressive') {
      if (lastPlayerCards <= 2 || wonWithDragon || trickPoints >= 28) return weakestBomb;
      return null;
    }
    if (playStyle === 'defensive') {
      if (lastPlayerCards <= 1 || wonWithDragon) return weakestBomb;
      return null;
    }
    if (lastPlayerCards <= 1 || wonWithDragon || trickPoints >= 50) return weakestBomb;
    return null;
  }

  // 어려움: 성향별 기습 폭탄 타이밍 뚜렷하게 차별화 (0점 트릭 무리 폭탄은 금지해 승률 밸런스 유지!)
  // - 공격적: 상대 ≤3장, 티츄 선언자 ≤6장, 용, 또는 22점+ 트릭에 과감히 기습!
  // - 균형: 상대 ≤2장, 티츄 선언자 ≤5장, 용, 또는 35점+ 트릭
  // - 수비적: 상대 ≤1장, 티츄 선언자 ≤3장, 용, 또는 45점+ 초대형 트릭만 철저히 아껴 방어!
  if (playStyle === 'aggressive') {
    if (
      lastPlayerCards <= 3 ||
      (lastPlayerCalledTichu && lastPlayerCards <= 6) ||
      wonWithDragon ||
      trickPoints >= profile.bombPointThreshold
    ) {
      return weakestBomb;
    }
    return null;
  }

  if (playStyle === 'defensive') {
    if (
      lastPlayerCards <= 1 ||
      (lastPlayerCalledTichu && lastPlayerCards <= 3) ||
      wonWithDragon ||
      trickPoints >= 45
    ) {
      return weakestBomb;
    }
    return null;
  }

  // 어려움·균형 성향
  if (
    lastPlayerCards <= 2 ||
    (lastPlayerCalledTichu && lastPlayerCards <= 5) ||
    wonWithDragon ||
    trickPoints >= 35
  ) {
    return weakestBomb;
  }

  return null;
}

// ---------------------------------------------------------------------------
// 5. 참새 소원 숫자 선택 & 용 트릭 상대 양도 선택
// ---------------------------------------------------------------------------

/** 참새를 냈을 때 부를 소원 숫자(2~14) 선택 */
export function decideWishRank(view: AiView, playedCombo: Combination): number | null {
  const remainingHand = view.myHand.filter(
    (c) => !playedCombo.cards.some((pc) => pc.id === c.id),
  );
  const myRanks = new Set(remainingHand.filter((c) => c.special === null).map((c) => c.rank));

  // 이미 4장이 전부 공개된 숫자는 소원을 불러도 의미 없음
  const seenCounts = new Map<number, number>();
  for (const c of [...view.playedCardsPublic, ...playedCombo.cards, ...remainingHand]) {
    if (c.special === null) {
      seenCounts.set(c.rank, (seenCounts.get(c.rank) ?? 0) + 1);
    }
  }

  // 어려움: 내가 상대에게 교환으로 넘겨준 카드 중 '중상위 카드(9 이상)'가 아직 안 나왔을 때만 저격!
  // (낮은 2~8을 부르면 오히려 상대가 쓰레기 카드를 공짜로 털어낼 수 있으므로 절대 저격 금지)
  if (view.difficulty === 'hard') {
    const opponents = getOpponents(view.seat);
    for (const opp of opponents) {
      const given = view.myExchangeMemory.givenTo[opp];
      if (
        given &&
        given.special === null &&
        given.rank >= 9 &&
        !myRanks.has(given.rank) &&
        !view.playedCardsPublic.some((c) => c.id === given.id)
      ) {
        return given.rank;
      }
    }
  }

  // 내가 안 들고 있는 높은 숫자(A → K → Q → J → 10...) 중 아직 남은 숫자 선택
  const preferredOrder =
    view.difficulty === 'beginner'
      ? [10, 11, 12, 9, 8, 13, 14, 7, 6, 5, 4, 3, 2]
      : [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

  for (const r of preferredOrder) {
    if (!myRanks.has(r) && (seenCounts.get(r) ?? 0) < 4) {
      return r;
    }
  }

  // 전부 들고 있거나 거의 다 나왔으면 남은 아무 숫자나 선택
  for (let r = 14; r >= 2; r--) {
    if ((seenCounts.get(r) ?? 0) < 4) return r;
  }

  return null;
}

/** 용으로 트릭을 이겼을 때 양도할 상대(두 명 중 1명) 선택 */
export function decideDragonGiftRecipient(view: AiView): Seat {
  const [opp1, opp2] = getOpponents(view.seat);

  // 전략 원리 (모든 난이도 공통 상식):
  // 꼴찌(4등)가 모은 트릭은 1등에게 이관됩니다!
  // 따라서 '꼴찌가 될 가능성이 더 높은 상대(손패가 많이 남은 상대, 아직 완주하지 않은 상대)'에게 넘기는 것이 유리합니다.
  const scoreRecipient = (opp: Seat): number => {
    let score = 0;
    const cards = view.handCounts[opp];

    // 이미 1등으로 완주한 상대에게 주면 점수가 100% 상대 팀에 확정되므로 최악! (전 난이도 공통 상식)
    if (view.finishOrder[0] === opp) {
      score -= 1000;
    } else if (cards === 0) {
      // 이미 2등/3등으로 나간 상대도 꼴찌가 될 수 없음
      score -= 500;
    } else if (view.difficulty === 'hard') {
      // 어려움: 손패가 많이 남은 상대(꼴찌 후보)를 정밀 가중치로 선택
      score += cards * 24;
    } else if (view.difficulty === 'normal') {
      // 보통: 장수 차이를 적당히 참고
      score += cards * 10;
    } else {
      // 입문: 1등/완주자만 피하고 장수 차이는 크게 계산하지 않음
      score += cards * 2;
    }

    // 어려움: 티츄를 선언한 상대는 1등 노리는 강패이므로 양도 강력 회피
    if (view.difficulty === 'hard' && view.tichuCalls[opp] !== 'none') {
      score -= 50;
    } else if (view.difficulty === 'normal' && view.tichuCalls[opp] !== 'none') {
      score -= 15;
    }

    return score;
  };

  return scoreRecipient(opp1) >= scoreRecipient(opp2) ? opp1 : opp2;
}
