// 100% 티츄 공식 룰 기반 순수 상태 머신 (모든 상태 전이는 불변이며 JSON 직렬화 가능)

import {
  canBeat,
  detectCombination,
  doesPlayFulfillWish,
  generateAllLegalPlays,
  mustFulfillWish,
} from './combos';
import {
  createEmptyBehaviorStats,
  normalizeBehaviorStats,
} from './playstyleAnalysis';
import {
  createDeck,
  createRng,
  formatCardName,
  formatComboLabel,
  formatRank,
  getLeftSeat,
  getOpponents,
  getPartner,
  getRightSeat,
  getTeam,
  SEAT_NAMES_KO,
  shuffleDeck,
  sortCards,
  sumCardPoints,
} from './deck';
import type {
  Card,
  Combination,
  ExchangeSelection,
  GameState,
  PlayStyle,
  PlayerBehaviorStats,
  RoundScoreBreakdown,
  Seat,
  SeatDifficulties,
  SeatPlayStyles,
  SeatPlayStyleSettings,
  Team,
  TrickState,
} from './types';

export const TARGET_MATCH_SCORE = 1000;

export const ALL_SEATS: readonly Seat[] = [0, 1, 2, 3] as const;

const PLAY_STYLE_POOL: readonly PlayStyle[] = ['aggressive', 'balanced', 'defensive'] as const;

/** 'random'이 포함된 좌석별 성향 설정을 실제 매치용 성향(공격/균형/수비)으로 확정합니다. */
export function resolveSeatPlayStyles(
  settings?: Partial<SeatPlayStyleSettings>,
  seed?: number,
): SeatPlayStyles {
  const rng = seed !== undefined ? createRng(seed + 7919) : Math.random;
  const pick = (setting: SeatPlayStyleSettings[1] | undefined): PlayStyle => {
    if (setting === 'aggressive' || setting === 'balanced' || setting === 'defensive') {
      return setting;
    }
    if (setting === 'random') {
      return PLAY_STYLE_POOL[Math.floor(rng() * PLAY_STYLE_POOL.length)];
    }
    return 'balanced';
  };

  return {
    1: pick(settings?.[1]),
    2: pick(settings?.[2]),
    3: pick(settings?.[3]),
  };
}

function createEmptyTrick(): TrickState {
  return {
    pile: [],
    currentCombo: null,
    lastPlayer: null,
    passedSeats: [],
    history: [],
  };
}

/** 파트너에게 건네는 교환 카드가 고가치 서포트 카드(개·봉황·용·K·A)인지 판별 */
function isPartnerSupportCard(card: Card): boolean {
  return (
    card.special === 'dog' ||
    card.special === 'phoenix' ||
    card.special === 'dragon' ||
    card.rank >= 13
  );
}

/** 고득점(15점 이상) 트릭이거나 상대 중 1명이 2장 이하인 위기 견제 상황인지 판별 */
function isClutchDefenseSituation(state: GameState): boolean {
  if (
    state.trick.currentCombo === null ||
    state.trick.lastPlayer === null ||
    getTeam(state.trick.lastPlayer) !== 'opp'
  ) {
    return false;
  }
  return (
    sumCardPoints(state.trick.pile) >= 15 ||
    state.hands[1].length <= 2 ||
    state.hands[3].length <= 2
  );
}

/** 사용자(좌석 0)의 정규 후공 차례에 소원 강제 없이 일반 패(폭탄 제외)로 이길 선택지가 있는지 확인 */
function hasVoluntaryNonBombPlay(state: GameState): boolean {
  if (state.currentTurn !== 0 || state.trick.currentCombo === null) {
    return false;
  }
  if (
    state.activeWish !== null &&
    mustFulfillWish(state.hands[0], state.trick.currentCombo, state.activeWish)
  ) {
    return false;
  }
  return generateAllLegalPlays(
    state.hands[0],
    state.trick.currentCombo,
    state.activeWish,
  ).some((c) => !c.isBomb);
}

/** 특정 좌석 이후 반시계 방향으로 손패가 남아 있는 다음 플레이어 반환 */
export function getNextActiveSeat(hands: Record<Seat, Card[]>, fromSeat: Seat): Seat {
  for (let offset = 1; offset <= 4; offset++) {
    const candidate = ((fromSeat + offset) % 4) as Seat;
    if (hands[candidate].length > 0) {
      return candidate;
    }
  }
  return fromSeat;
}

/** 현재 손패가 남아 있는 좌석 목록 반환 */
export function getActiveSeats(hands: Record<Seat, Card[]>): Seat[] {
  return ALL_SEATS.filter((s) => hands[s].length > 0);
}

/** 새 매치(1라운드 8장 선배분) 생성 */
export function createMatch(
  difficulties: SeatDifficulties,
  seed?: number,
  playStyleSettings?: Partial<SeatPlayStyleSettings>,
): GameState {
  const matchId = `match-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const playStyles = resolveSeatPlayStyles(playStyleSettings, seed);
  return dealRound(
    {
      version: 1,
      matchId,
      difficulties: { ...difficulties },
      playStyles,
      roundNumber: 0,
      scores: { our: 0, opp: 0 },
      phase: 'grand_tichu',
      pendingSixCards: { 0: [], 1: [], 2: [], 3: [] },
      hands: { 0: [], 1: [], 2: [], 3: [] },
      grandTichuDecided: { 0: false, 1: false, 2: false, 3: false },
      tichuCalls: { 0: 'none', 1: 'none', 2: 'none', 3: 'none' },
      hasPlayedCard: { 0: false, 1: false, 2: false, 3: false },
      wonTricks: { 0: [], 1: [], 2: [], 3: [] },
      finishOrder: [],
      currentTurn: 0,
      trick: createEmptyTrick(),
      activeWish: null,
      pendingWishSeat: null,
      pendingDragonGift: null,
      myReceivedExchange: null,
      exchangeMemory: {
        0: { givenTo: {}, receivedFrom: {} },
        1: { givenTo: {}, receivedFrom: {} },
        2: { givenTo: {}, receivedFrom: {} },
        3: { givenTo: {}, receivedFrom: {} },
      },
      playedCardsPublic: [],
      bombsUsedThisRound: { our: 0, opp: 0 },
      currentRoundBehavior: createEmptyBehaviorStats(),
      lastActionText: '새 게임이 시작되었습니다. 처음 8장을 보고 라지 티츄 여부를 결정하세요.',
      lastRoundBreakdown: null,
      roundHistory: [],
      matchWinner: null,
      statsRecorded: false,
      behaviorRecordedRounds: 0,
    },
    seed,
  );
}

/** 다음 라운드를 위한 56장 셔플 및 8장 선배분(나머지 6장은 pendingSixCards에 보관) */
export function dealRound(prevState: GameState, seed?: number): GameState {
  const rng = createRng(seed);
  const deck = shuffleDeck(createDeck(), rng);

  const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  const pendingSixCards: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };

  // 각 플레이어에게 먼저 8장씩 배분하고, 나머지 6장을 대기열에 저장
  for (let i = 0; i < 4; i++) {
    const seat = i as Seat;
    const base = i * 14;
    hands[seat] = sortCards(deck.slice(base, base + 8));
    pendingSixCards[seat] = deck.slice(base + 8, base + 14);
  }

  const nextRound = prevState.roundNumber + 1;

  return {
    ...prevState,
    roundNumber: nextRound,
    phase: 'grand_tichu',
    pendingSixCards,
    hands,
    grandTichuDecided: { 0: false, 1: false, 2: false, 3: false },
    tichuCalls: { 0: 'none', 1: 'none', 2: 'none', 3: 'none' },
    hasPlayedCard: { 0: false, 1: false, 2: false, 3: false },
    wonTricks: { 0: [], 1: [], 2: [], 3: [] },
    finishOrder: [],
    currentTurn: 0,
    trick: createEmptyTrick(),
    activeWish: null,
    pendingWishSeat: null,
    pendingDragonGift: null,
    myReceivedExchange: null,
    exchangeMemory: {
      0: { givenTo: {}, receivedFrom: {} },
      1: { givenTo: {}, receivedFrom: {} },
      2: { givenTo: {}, receivedFrom: {} },
      3: { givenTo: {}, receivedFrom: {} },
    },
    playedCardsPublic: [],
    bombsUsedThisRound: { our: 0, opp: 0 },
    currentRoundBehavior: createEmptyBehaviorStats(),
    lastActionText: `${nextRound}라운드 시작 — 8장을 확인하고 라지 티츄 선언 여부를 선택하세요.`,
    lastRoundBreakdown: null,
  };
}

/** 라지 티츄 선언 또는 패스 처리 (4명 모두 결정하면 나머지 6장 배분 후 교환 단계로 전환) */
export function declareGrandTichu(
  state: GameState,
  seat: Seat,
  wantsGrand: boolean,
): GameState {
  if (state.phase !== 'grand_tichu') {
    throw new Error('라지 티츄는 8장 선배분 단계에서만 선언할 수 있습니다.');
  }
  if (state.grandTichuDecided[seat]) {
    throw new Error(`${SEAT_NAMES_KO[seat]}은(는) 이미 라지 티츄 결정을 마쳤습니다.`);
  }

  const grandTichuDecided = { ...state.grandTichuDecided, [seat]: true };
  const tichuCalls = {
    ...state.tichuCalls,
    [seat]: wantsGrand ? ('grand' as const) : ('none' as const),
  };

  let lastActionText = wantsGrand
    ? `${SEAT_NAMES_KO[seat]}이(가) 라지 티츄를 선언했습니다! (+200 / -200)`
    : state.lastActionText;

  // 4명 모두 결정 완료 시 나머지 6장 배분 후 교환 단계 진입
  const allDecided = ALL_SEATS.every((s) => grandTichuDecided[s]);
  if (allDecided) {
    const fullHands: Record<Seat, Card[]> = {
      0: sortCards([...state.hands[0], ...state.pendingSixCards[0]]),
      1: sortCards([...state.hands[1], ...state.pendingSixCards[1]]),
      2: sortCards([...state.hands[2], ...state.pendingSixCards[2]]),
      3: sortCards([...state.hands[3], ...state.pendingSixCards[3]]),
    };
    const grandCallers = ALL_SEATS.filter((s) => tichuCalls[s] === 'grand').map(
      (s) => SEAT_NAMES_KO[s],
    );
    lastActionText =
      grandCallers.length > 0
        ? `라지 티츄: ${grandCallers.join(', ')} — 14장 배분 완료! 교환할 카드 3장을 선택하세요.`
        : '14장 배분 완료! 왼쪽 상대·파트너·오른쪽 상대에게 줄 카드 3장을 선택하세요.';

    return {
      ...state,
      phase: 'exchange',
      hands: fullHands,
      pendingSixCards: { 0: [], 1: [], 2: [], 3: [] },
      grandTichuDecided,
      tichuCalls,
      lastActionText,
    };
  }

  return {
    ...state,
    grandTichuDecided,
    tichuCalls,
    lastActionText,
  };
}

/** 4명 동시 3장 카드 교환 실행 */
export function submitAllExchanges(
  state: GameState,
  selections: Record<Seat, ExchangeSelection>,
  skipReview = false,
): GameState {
  if (state.phase !== 'exchange') {
    throw new Error('카드 교환 단계가 아닙니다.');
  }

  // 유효성 검증: 모든 좌석이 자기 패에서 서로 다른 3장을 골랐는지 확인
  for (const seat of ALL_SEATS) {
    const sel = selections[seat];
    const pickedIds = [sel.toLeft.id, sel.toPartner.id, sel.toRight.id];
    if (new Set(pickedIds).size !== 3) {
      throw new Error(`${SEAT_NAMES_KO[seat]}의 교환 카드 3장이 중복되었습니다.`);
    }
    const handIds = new Set(state.hands[seat].map((c) => c.id));
    for (const id of pickedIds) {
      if (!handIds.has(id)) {
        throw new Error(`${SEAT_NAMES_KO[seat]}의 손패에 없는 카드를 교환하려 했습니다.`);
      }
    }
  }

  const newHands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  const exchangeMemory: GameState['exchangeMemory'] = {
    0: { givenTo: {}, receivedFrom: {} },
    1: { givenTo: {}, receivedFrom: {} },
    2: { givenTo: {}, receivedFrom: {} },
    3: { givenTo: {}, receivedFrom: {} },
  };

  // 먼저 보낼 카드 3장을 각 손패에서 제거
  for (const seat of ALL_SEATS) {
    const sel = selections[seat];
    const removeIds = new Set([sel.toLeft.id, sel.toPartner.id, sel.toRight.id]);
    newHands[seat] = state.hands[seat].filter((c) => !removeIds.has(c.id));
  }

  // 동시 전달
  for (const seat of ALL_SEATS) {
    const sel = selections[seat];
    const leftSeat = getLeftSeat(seat);
    const partnerSeat = getPartner(seat);
    const rightSeat = getRightSeat(seat);

    newHands[leftSeat].push(sel.toLeft);
    newHands[partnerSeat].push(sel.toPartner);
    newHands[rightSeat].push(sel.toRight);

    exchangeMemory[seat].givenTo[leftSeat] = sel.toLeft;
    exchangeMemory[seat].givenTo[partnerSeat] = sel.toPartner;
    exchangeMemory[seat].givenTo[rightSeat] = sel.toRight;

    exchangeMemory[leftSeat].receivedFrom[seat] = sel.toLeft;
    exchangeMemory[partnerSeat].receivedFrom[seat] = sel.toPartner;
    exchangeMemory[rightSeat].receivedFrom[seat] = sel.toRight;
  }

  // 정렬 후 참새(Mah Jong) 보유자를 찾아 선공 지정
  let mahjongHolder: Seat = 0;
  for (const seat of ALL_SEATS) {
    newHands[seat] = sortCards(newHands[seat]);
    if (newHands[seat].some((c) => c.special === 'mahjong')) {
      mahjongHolder = seat;
    }
  }

  const myReceivedExchange = {
    fromLeft: exchangeMemory[0].receivedFrom[getLeftSeat(0)]!,
    fromPartner: exchangeMemory[0].receivedFrom[getPartner(0)]!,
    fromRight: exchangeMemory[0].receivedFrom[getRightSeat(0)]!,
  };

  const baseBehavior = normalizeBehaviorStats(state.currentRoundBehavior);
  const nextBehavior: PlayerBehaviorStats = {
    ...baseBehavior,
    exchangesCount: baseBehavior.exchangesCount + 1,
    partnerGoodExchanges:
      baseBehavior.partnerGoodExchanges + (isPartnerSupportCard(selections[0].toPartner) ? 1 : 0),
  };

  return {
    ...state,
    phase: skipReview ? 'playing' : 'exchange_review',
    hands: newHands,
    currentTurn: mahjongHolder,
    myReceivedExchange,
    exchangeMemory,
    currentRoundBehavior: nextBehavior,
    lastActionText: skipReview
      ? `교환 완료! 참새를 가진 ${SEAT_NAMES_KO[mahjongHolder]}부터 선공합니다.`
      : '교환된 카드 3장을 확인하세요. 준비되면 게임을 시작합니다.',
  };
}

/** 받은 카드 확인 후 본격적인 트릭 플레이 시작 */
export function beginPlayAfterExchange(state: GameState): GameState {
  if (state.phase !== 'exchange_review') return state;
  return {
    ...state,
    phase: 'playing',
    lastActionText: `참새를 가진 ${SEAT_NAMES_KO[state.currentTurn]}부터 선공합니다.`,
  };
}

/** 스몰 티츄 선언 가능 여부 확인 (첫 카드를 내기 전, 라지/스몰 미선언, 14장 보유) */
export function canDeclareSmallTichu(state: GameState, seat: Seat): boolean {
  if (
    state.phase !== 'exchange' &&
    state.phase !== 'exchange_review' &&
    state.phase !== 'playing' &&
    state.phase !== 'wish_select' &&
    state.phase !== 'dragon_gift'
  ) {
    return false;
  }
  return (
    state.tichuCalls[seat] === 'none' &&
    !state.hasPlayedCard[seat] &&
    state.hands[seat].length === 14
  );
}

/** 스몰 티츄 선언 */
export function declareSmallTichu(state: GameState, seat: Seat): GameState {
  if (!canDeclareSmallTichu(state, seat)) {
    throw new Error(`${SEAT_NAMES_KO[seat]}은(는) 지금 스몰 티츄를 선언할 수 없습니다.`);
  }
  return {
    ...state,
    tichuCalls: { ...state.tichuCalls, [seat]: 'small' },
    lastActionText: `${SEAT_NAMES_KO[seat]}이(가) 스몰 티츄를 선언했습니다! (+100 / -100)`,
  };
}

/** 카드 플레이 유효성 검사 (UI 실시간 피드백 및 엔진 보호 겸용) */
export function validatePlay(
  state: GameState,
  seat: Seat,
  cardIds: string[],
): { ok: true; combo: Combination; isBombInterrupt: boolean } | { ok: false; reason: string } {
  if (state.phase !== 'playing') {
    return { ok: false, reason: '지금은 카드를 낼 수 있는 단계가 아닙니다.' };
  }
  if (cardIds.length === 0) {
    return { ok: false, reason: '낼 카드를 선택해 주세요.' };
  }
  if (new Set(cardIds).size !== cardIds.length) {
    return { ok: false, reason: '중복된 카드가 포함되어 있습니다.' };
  }

  const hand = state.hands[seat];
  const cardMap = new Map(hand.map((c) => [c.id, c]));
  const selectedCards: Card[] = [];
  for (const id of cardIds) {
    const found = cardMap.get(id);
    if (!found) {
      return { ok: false, reason: '손패에 없는 카드입니다.' };
    }
    selectedCards.push(found);
  }

  const combo = detectCombination(selectedCards, state.trick.currentCombo);
  if (!combo) {
    return { ok: false, reason: '유효한 티츄 족보가 아닙니다.' };
  }

  const isMyTurn = state.currentTurn === seat;
  const isBombInterrupt = !isMyTurn && combo.isBomb;

  if (!isMyTurn) {
    if (!combo.isBomb) {
      return { ok: false, reason: '내 차례가 아닙니다.' };
    }
    if (state.trick.currentCombo === null || state.trick.currentCombo.type === 'dog') {
      return { ok: false, reason: '폭탄 끼어들기는 테이블에 카드가 나와 있을 때만 가능합니다.' };
    }
  }

  if (!canBeat(combo, state.trick.currentCombo)) {
    if (combo.type === 'dog') {
      return { ok: false, reason: '개 카드는 선공일 때만 낼 수 있습니다.' };
    }
    if (
      combo.type === 'single' &&
      combo.cards[0].special === 'phoenix' &&
      state.trick.currentCombo?.mainRank === 16
    ) {
      return { ok: false, reason: '봉황은 용 위에 낼 수 없습니다.' };
    }
    return { ok: false, reason: '현재 테이블 위 족보를 이길 수 없습니다.' };
  }

  // 내 정규 차례일 때 참새 소원 강제성 검사
  if (isMyTurn && state.activeWish !== null) {
    if (mustFulfillWish(hand, state.trick.currentCombo, state.activeWish)) {
      if (!doesPlayFulfillWish(combo.cards, state.activeWish)) {
        return {
          ok: false,
          reason: `참새 소원(${formatRank(state.activeWish)})을 포함한 족보를 반드시 내야 합니다.`,
        };
      }
    }
  }

  return { ok: true, combo, isBombInterrupt };
}

/** 패스 가능 여부 확인 */
export function validatePass(
  state: GameState,
  seat: Seat,
): { ok: true } | { ok: false; reason: string } {
  if (state.phase !== 'playing') {
    return { ok: false, reason: '지금은 패스할 수 없습니다.' };
  }
  if (state.currentTurn !== seat) {
    return { ok: false, reason: '내 차례가 아닙니다.' };
  }
  if (state.trick.currentCombo === null) {
    return { ok: false, reason: '선공 차례에는 패스할 수 없습니다.' };
  }
  if (state.activeWish !== null) {
    if (mustFulfillWish(state.hands[seat], state.trick.currentCombo, state.activeWish)) {
      return {
        ok: false,
        reason: `참새 소원(${formatRank(state.activeWish)})을 낼 수 있으므로 패스할 수 없습니다.`,
      };
    }
  }
  return { ok: true };
}

/** 카드 플레이 실행 (내 차례 플레이 & 폭탄 끼어들기 통합 처리) */
export function playCards(
  state: GameState,
  seat: Seat,
  cardIds: string[],
  options?: { wishRank?: number | null },
): GameState {
  const check = validatePlay(state, seat, cardIds);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const { combo, isBombInterrupt } = check;
  const removedSet = new Set(cardIds);
  const nextHand = state.hands[seat].filter((c) => !removedSet.has(c.id));
  const hands: Record<Seat, Card[]> = { ...state.hands, [seat]: nextHand };
  const hasPlayedCard = { ...state.hasPlayedCard, [seat]: true };
  const playedCardsPublic = [...state.playedCardsPublic, ...combo.cards];
  const prevBombs = state.bombsUsedThisRound ?? { our: 0, opp: 0 };
  const bombsUsedThisRound = combo.isBomb
    ? {
        ...prevBombs,
        [getTeam(seat)]: prevBombs[getTeam(seat)] + 1,
      }
    : prevBombs;

  // 사용자(좌석 0) 플레이 성향 행동 집계 (AI 좌석에는 실행하지 않아 성능 영향 0)
  let currentRoundBehavior = state.currentRoundBehavior
    ? { ...state.currentRoundBehavior }
    : createEmptyBehaviorStats();
  if (seat === 0) {
    if (combo.isBomb) {
      currentRoundBehavior.bombsPlayed += 1;
      if (isBombInterrupt) {
        currentRoundBehavior.interruptBombs += 1;
      }
    }
    if (combo.type === 'dog') {
      currentRoundBehavior.dogPlays += 1;
    } else if (state.trick.currentCombo === null) {
      currentRoundBehavior.leadPlays += 1;
      if (combo.length >= 2) {
        currentRoundBehavior.multiCardLeads += 1;
      }
    } else if (
      state.currentTurn === 0 &&
      state.trick.lastPlayer !== null &&
      hasVoluntaryNonBombPlay(state)
    ) {
      if (getTeam(state.trick.lastPlayer) === 'opp') {
        currentRoundBehavior.oppFollowOpportunities += 1;
        currentRoundBehavior.oppFollowPlays += 1;
        if (isClutchDefenseSituation(state)) {
          currentRoundBehavior.clutchDefenseOpportunities += 1;
          currentRoundBehavior.clutchDefensePlays += 1;
        }
      } else if (state.trick.lastPlayer === 2) {
        currentRoundBehavior.partnerFollowOpportunities += 1;
      }
    }
  }

  // 참새 소원 충족 여부 확인
  let activeWish = state.activeWish;
  let wishFulfilledText = '';
  if (activeWish !== null && doesPlayFulfillWish(combo.cards, activeWish)) {
    wishFulfilledText = ` (소원 ${formatRank(activeWish)} 충족!)`;
    activeWish = null;
  }

  // 완주(손패 0장) 확인
  const finishOrder =
    nextHand.length === 0 ? [...state.finishOrder, seat] : [...state.finishOrder];

  const isOneTwo =
    finishOrder.length === 2 && getTeam(finishOrder[0]) === getTeam(finishOrder[1]);
  const isThreeOut = finishOrder.length >= 3;

  // 1) 개(Dog) 카드 처리: 선공을 파트너에게 즉시 넘김 (폭탄/응수 불가)
  if (combo.type === 'dog') {
    const dogTrick: TrickState = {
      pile: [...combo.cards],
      currentCombo: combo,
      lastPlayer: seat,
      passedSeats: [],
      history: [{ seat, combo }],
    };
    const intermediate: GameState = {
      ...state,
      hands,
      hasPlayedCard,
      playedCardsPublic,
      currentRoundBehavior,
      finishOrder,
      activeWish,
      trick: isOneTwo || isThreeOut ? dogTrick : createEmptyTrick(),
      lastActionText: `${SEAT_NAMES_KO[seat]}이(가) 개를 내어 파트너에게 선을 넘겼습니다.`,
    };

    if (isOneTwo || isThreeOut) {
      return finalizeRound(intermediate);
    }

    // 파트너가 남아 있으면 파트너에게, 이미 나갔으면 파트너 다음 활성 좌석에게 선 전달
    const partner = getPartner(seat);
    const nextLeader =
      hands[partner].length > 0 ? partner : getNextActiveSeat(hands, partner);

    return {
      ...intermediate,
      currentTurn: nextLeader,
      lastActionText: `${SEAT_NAMES_KO[seat]}이(가) 개를 냈습니다 → ${SEAT_NAMES_KO[nextLeader]} 선공!`,
    };
  }

  // 2) 일반 조합 또는 폭탄 처리
  const updatedPile = [...state.trick.pile, ...combo.cards];
  const updatedTrick: TrickState = {
    pile: updatedPile,
    currentCombo: combo,
    lastPlayer: seat,
    passedSeats: [],
    history: [...state.trick.history, { seat, combo }],
  };

  const actionPrefix = isBombInterrupt
    ? `💥 ${SEAT_NAMES_KO[seat]} 폭탄 끼어들기! `
    : `${SEAT_NAMES_KO[seat]}: `;
  const actionLabel = `${actionPrefix}${formatComboLabel(combo.type, combo.mainRank, combo.length)}${wishFulfilledText}`;

  const baseNextState: GameState = {
    ...state,
    hands,
    hasPlayedCard,
    playedCardsPublic,
    bombsUsedThisRound,
    currentRoundBehavior,
    finishOrder,
    activeWish,
    trick: updatedTrick,
    lastActionText: actionLabel,
  };

  // 원투(1·2등 같은 팀) 달성 시 카드 점수 무시하고 즉시 라운드 종료 (단, 복기용 트릭 점수와 마지막 플레이는 보존)
  if (isOneTwo) {
    const wonTricks = {
      ...baseNextState.wonTricks,
      [seat]: [...baseNextState.wonTricks[seat], ...updatedPile],
    };
    return finalizeRound({
      ...baseNextState,
      wonTricks,
    });
  }

  // 3명 완주 시 라운드 종료 (단, 마지막 카드가 용이면 남은 상대에게 자동 양도 또는 선택 후 종료)
  if (isThreeOut) {
    const isDragonLastPlay =
      combo.type === 'single' && combo.cards[0].special === 'dragon';
    if (isDragonLastPlay) {
      return handleDragonTrickWin(baseNextState, seat, updatedPile, seat, true);
    }

    const wonTricks = {
      ...baseNextState.wonTricks,
      [seat]: [...baseNextState.wonTricks[seat], ...updatedPile],
    };
    return finalizeRound({
      ...baseNextState,
      wonTricks,
    });
  }

  // 참새가 포함된 플레이인 경우 소원 처리
  const playedMahjong = combo.cards.some((c) => c.special === 'mahjong');
  if (playedMahjong) {
    if (options && options.wishRank !== undefined) {
      const wish = options.wishRank;
      if (wish !== null && (wish < 2 || wish > 14 || !Number.isInteger(wish))) {
        throw new Error('참새 소원 숫자는 2~A(14) 사이여야 합니다.');
      }
      const nextTurn = getNextActiveSeat(hands, seat);
      return {
        ...baseNextState,
        activeWish: wish,
        currentTurn: nextTurn,
        lastActionText:
          wish !== null
            ? `${actionLabel} — 소원: ${formatRank(wish)}!`
            : `${actionLabel} — 소원 없음`,
      };
    }
    // 소원 숫자를 UI에서 입력받도록 대기
    return {
      ...baseNextState,
      phase: 'wish_select',
      pendingWishSeat: seat,
      lastActionText: `${SEAT_NAMES_KO[seat]}이(가) 참새를 냈습니다. 소원 숫자를 선택하세요.`,
    };
  }

  // 다음 활성 플레이어에게 차례 이동
  const nextTurn = getNextActiveSeat(hands, seat);
  return {
    ...baseNextState,
    currentTurn: nextTurn,
  };
}

/** 참새 소원 선택 완료 */
export function selectWish(state: GameState, wishRank: number | null): GameState {
  if (state.phase !== 'wish_select' || state.pendingWishSeat === null) {
    throw new Error('참새 소원을 선택할 상태가 아닙니다.');
  }
  if (wishRank !== null && (wishRank < 2 || wishRank > 14 || !Number.isInteger(wishRank))) {
    throw new Error('소원 숫자는 2~A(14) 중 하나여야 합니다.');
  }

  const wishSeat = state.pendingWishSeat;
  const nextTurn = getNextActiveSeat(state.hands, wishSeat);

  return {
    ...state,
    phase: 'playing',
    activeWish: wishRank,
    pendingWishSeat: null,
    currentTurn: nextTurn,
    lastActionText:
      wishRank !== null
        ? `${SEAT_NAMES_KO[wishSeat]}의 참새 소원: ${formatRank(wishRank)}!`
        : `${SEAT_NAMES_KO[wishSeat]}이(가) 소원을 부르지 않았습니다.`,
  };
}

/** 차례 패스 및 트릭 종료(승자 결정) 처리 */
export function passTurn(state: GameState, seat: Seat): GameState {
  const check = validatePass(state, seat);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const passedSeats = state.trick.passedSeats.includes(seat)
    ? [...state.trick.passedSeats]
    : [...state.trick.passedSeats, seat];

  // 사용자(좌석 0) 자발적 패스 / 파트너 양보 / 위기 방어 포기 집계
  let currentRoundBehavior = state.currentRoundBehavior
    ? { ...state.currentRoundBehavior }
    : createEmptyBehaviorStats();
  if (
    seat === 0 &&
    state.trick.currentCombo !== null &&
    state.trick.lastPlayer !== null &&
    hasVoluntaryNonBombPlay(state)
  ) {
    if (getTeam(state.trick.lastPlayer) === 'opp') {
      currentRoundBehavior.oppFollowOpportunities += 1;
      if (isClutchDefenseSituation(state)) {
        currentRoundBehavior.clutchDefenseOpportunities += 1;
      }
    } else if (state.trick.lastPlayer === 2) {
      currentRoundBehavior.partnerFollowOpportunities += 1;
      currentRoundBehavior.partnerYields += 1;
    }
  }

  const stateWithBehavior: GameState = {
    ...state,
    currentRoundBehavior,
  };

  const activeSeats = getActiveSeats(stateWithBehavior.hands);
  const lastPlayer = stateWithBehavior.trick.lastPlayer!;

  // 마지막으로 낸 사람 외의 모든 활성 플레이어가 패스했는지 확인
  const allOthersPassed = activeSeats.every(
    (s) => s === lastPlayer || passedSeats.includes(s),
  );

  if (!allOthersPassed) {
    const nextTurn = getNextActiveSeat(stateWithBehavior.hands, seat);
    return {
      ...stateWithBehavior,
      currentTurn: nextTurn,
      trick: {
        ...stateWithBehavior.trick,
        passedSeats,
      },
      lastActionText: `${SEAT_NAMES_KO[seat]} 패스`,
    };
  }

  // 트릭 종료: lastPlayer가 트릭 승리!
  const winner = lastPlayer;
  const winningCombo = stateWithBehavior.trick.currentCombo!;
  const pile = [...stateWithBehavior.trick.pile];
  const nextLeader =
    stateWithBehavior.hands[winner].length > 0
      ? winner
      : getNextActiveSeat(stateWithBehavior.hands, winner);

  // 용 싱글로 트릭을 이긴 경우: 공식 규칙에 따라 상대 팀 중 1명에게 트릭 전체를 양도
  const wonWithDragon =
    winningCombo.type === 'single' && winningCombo.cards[0].special === 'dragon';

  if (wonWithDragon) {
    return handleDragonTrickWin(stateWithBehavior, winner, pile, nextLeader, false);
  }

  // 일반 트릭 회수
  const wonTricks = {
    ...stateWithBehavior.wonTricks,
    [winner]: [...stateWithBehavior.wonTricks[winner], ...pile],
  };

  return {
    ...stateWithBehavior,
    wonTricks,
    trick: createEmptyTrick(),
    currentTurn: nextLeader,
    lastActionText: `${SEAT_NAMES_KO[winner]} 트릭 획득! → ${SEAT_NAMES_KO[nextLeader]} 선공`,
  };
}

/**
 * 용 트릭 승리 처리:
 * - 상대 팀 2명이 모두 남아 있으면 양도 대상을 선택(dragon_gift)
 * - 상대 팀 중 1명이 이미 완주해 1명만 남아 있으면 선택 창 없이 남은 상대에게 자동 양도
 */
function handleDragonTrickWin(
  state: GameState,
  winner: Seat,
  pile: Card[],
  nextLeader: Seat,
  endsRoundAfterGift: boolean,
): GameState {
  const activeOpponents = getOpponents(winner).filter((opp) => state.hands[opp].length > 0);

  if (activeOpponents.length === 1) {
    const soleRecipient = activeOpponents[0];
    const wonTricks = {
      ...state.wonTricks,
      [soleRecipient]: [...state.wonTricks[soleRecipient], ...pile],
    };
    const updated: GameState = {
      ...state,
      wonTricks,
      trick: endsRoundAfterGift ? state.trick : createEmptyTrick(),
      pendingDragonGift: null,
      lastActionText: `상대 팀 중 ${SEAT_NAMES_KO[soleRecipient]}만 남아 용 트릭을 자동 양도했습니다.`,
    };

    if (endsRoundAfterGift) {
      return finalizeRound(updated);
    }

    return {
      ...updated,
      phase: 'playing',
      currentTurn: nextLeader,
    };
  }

  return {
    ...state,
    phase: 'dragon_gift',
    trick: endsRoundAfterGift ? state.trick : createEmptyTrick(),
    pendingDragonGift: {
      winner,
      pile,
      nextLeader,
      endsRoundAfterGift,
    },
    lastActionText: endsRoundAfterGift
      ? `${SEAT_NAMES_KO[winner]}이(가) 용으로 완주했습니다! 용 트릭을 양도할 상대를 선택하세요.`
      : `${SEAT_NAMES_KO[winner]}이(가) 용으로 트릭 승리! 트릭을 넘겨줄 상대를 선택하세요.`,
  };
}

/** 용 트릭 양도 처리 (반드시 상대 팀 좌석 중 1명에게 양도) */
export function resolveDragonGift(state: GameState, recipient: Seat): GameState {
  if (state.phase !== 'dragon_gift' || !state.pendingDragonGift) {
    throw new Error('용 트릭을 양도할 상태가 아닙니다.');
  }

  const { winner, pile, nextLeader, endsRoundAfterGift } = state.pendingDragonGift;
  if (getTeam(recipient) === getTeam(winner)) {
    throw new Error('용 트릭은 반드시 상대 팀 플레이어에게만 양도할 수 있습니다.');
  }

  const wonTricks = {
    ...state.wonTricks,
    [recipient]: [...state.wonTricks[recipient], ...pile],
  };

  const updated: GameState = {
    ...state,
    wonTricks,
    pendingDragonGift: null,
    lastActionText: `${SEAT_NAMES_KO[winner]}이(가) 용 트릭을 ${SEAT_NAMES_KO[recipient]}에게 양도했습니다.`,
  };

  if (endsRoundAfterGift) {
    return finalizeRound(updated);
  }

  return {
    ...updated,
    phase: 'playing',
    currentTurn: nextLeader,
  };
}

/** 라운드 최종 정산 (공식 룰: 원투 200점 / 꼴찌 패·트릭 이관 / 라지·스몰 티츄 정산 / 1000점 매치 판정) */
export function finalizeRound(state: GameState): GameState {
  const finishOrder = [...state.finishOrder];
  const remainingSeats = ALL_SEATS.filter((s) => !finishOrder.includes(s));

  const isOneTwo =
    finishOrder.length >= 2 && getTeam(finishOrder[0]) === getTeam(finishOrder[1]);

  let oneTwoTeam: Team | null = null;
  let cardPoints = { our: 0, opp: 0 };

  if (isOneTwo) {
    oneTwoTeam = getTeam(finishOrder[0]);
    cardPoints = oneTwoTeam === 'our' ? { our: 200, opp: 0 } : { our: 0, opp: 200 };
  } else {
    // 일반 종료: 3명 완주 + 1명 꼴찌
    const firstSeat = finishOrder[0];
    const lastSeat = remainingSeats[0];
    const firstTeam = getTeam(firstSeat);
    const lastTeam = getTeam(lastSeat);
    const oppOfLastTeam: Team = lastTeam === 'our' ? 'opp' : 'our';

    // 1) 각 좌석이 모은 트릭 점수 합산 (단, 꼴찌가 모은 트릭은 1등 팀에게 이관!)
    for (const seat of ALL_SEATS) {
      const pts = sumCardPoints(state.wonTricks[seat]);
      if (seat === lastSeat) {
        cardPoints[firstTeam] += pts;
      } else {
        cardPoints[getTeam(seat)] += pts;
      }
    }

    // 2) 꼴찌 손패에 남은 카드 점수는 꼴찌의 상대 팀에게 이관!
    const lastHandPts = sumCardPoints(state.hands[lastSeat]);
    cardPoints[oppOfLastTeam] += lastHandPts;

    // 완주 순서에 꼴찌 기록 추가 (UI 표기용)
    finishOrder.push(lastSeat);
  }

  // 라지/스몰 티츄 보너스 및 페널티 계산 (1등 완주 시 성공, 그 외 실패)
  const firstPlaceSeat = finishOrder[0];
  const tichuAdjustments: RoundScoreBreakdown['tichuAdjustments'] = [];
  const tichuTotals = { our: 0, opp: 0 };

  for (const seat of ALL_SEATS) {
    const call = state.tichuCalls[seat];
    if (call === 'none') continue;
    const team = getTeam(seat);
    const success = seat === firstPlaceSeat;
    const magnitude = call === 'grand' ? 200 : 100;
    const delta = success ? magnitude : -magnitude;
    tichuTotals[team] += delta;
    tichuAdjustments.push({ seat, team, call, success, delta });
  }

  const roundTotal = {
    our: cardPoints.our + tichuTotals.our,
    opp: cardPoints.opp + tichuTotals.opp,
  };

  const cumulativeScores = {
    our: state.scores.our + roundTotal.our,
    opp: state.scores.opp + roundTotal.opp,
  };

  const bombsUsed = state.bombsUsedThisRound
    ? { ...state.bombsUsedThisRound }
    : { our: 0, opp: 0 };

  const seatPoints: Record<Seat, { wonTrickPoints: number; remainingHandPoints: number }> = {
    0: {
      wonTrickPoints: sumCardPoints(state.wonTricks[0]),
      remainingHandPoints: sumCardPoints(state.hands[0]),
    },
    1: {
      wonTrickPoints: sumCardPoints(state.wonTricks[1]),
      remainingHandPoints: sumCardPoints(state.hands[1]),
    },
    2: {
      wonTrickPoints: sumCardPoints(state.wonTricks[2]),
      remainingHandPoints: sumCardPoints(state.hands[2]),
    },
    3: {
      wonTrickPoints: sumCardPoints(state.wonTricks[3]),
      remainingHandPoints: sumCardPoints(state.hands[3]),
    },
  };

  const baseBehavior = normalizeBehaviorStats(state.currentRoundBehavior);
  const myCall = state.tichuCalls[0];
  const playerBehavior: PlayerBehaviorStats = {
    ...baseBehavior,
    roundsTracked: 1,
    tichuCalls: myCall !== 'none' ? 1 : 0,
    grandTichuCalls: myCall === 'grand' ? 1 : 0,
    tichuSuccesses: myCall !== 'none' && firstPlaceSeat === 0 ? 1 : 0,
  };

  const breakdown: RoundScoreBreakdown = {
    roundNumber: state.roundNumber,
    oneTwoTeam,
    finishOrder,
    cardPoints,
    tichuAdjustments,
    bombsUsed,
    seatPoints,
    playerBehavior,
    roundTotal,
    cumulativeScores,
  };

  // 공식 1000점 매치 종료 판정 (동점 시 연장 라운드 진행)
  const reachedTarget =
    cumulativeScores.our >= TARGET_MATCH_SCORE ||
    cumulativeScores.opp >= TARGET_MATCH_SCORE;
  const isTie = cumulativeScores.our === cumulativeScores.opp;
  const matchEnded = reachedTarget && !isTie;
  const matchWinner: Team | null = matchEnded
    ? cumulativeScores.our > cumulativeScores.opp
      ? 'our'
      : 'opp'
    : null;

  const summaryText = oneTwoTeam
    ? `${oneTwoTeam === 'our' ? '우리 팀' : '상대 팀'} 원투 승리! (+200)`
    : `${state.roundNumber}라운드 종료 (우리 ${roundTotal.our >= 0 ? '+' : ''}${roundTotal.our} / 상대 ${roundTotal.opp >= 0 ? '+' : ''}${roundTotal.opp})`;

  const finalLogText =
    state.lastActionText && !state.lastActionText.includes('라운드 종료')
      ? `${state.lastActionText} · ${summaryText}`
      : summaryText;

  return {
    ...state,
    scores: cumulativeScores,
    finishOrder,
    // 마지막에 누가 어떤 카드를 냈는지 종료 확인 화면에서 그대로 볼 수 있도록 trick 유지!
    trick: state.trick,
    activeWish: null,
    pendingWishSeat: null,
    pendingDragonGift: null,
    phase: matchEnded ? 'match_over' : 'round_summary',
    lastRoundBreakdown: breakdown,
    roundHistory: [...state.roundHistory, breakdown],
    matchWinner,
    lastActionText: finalLogText,
  };
}

/** 라운드 정산 확인 후 다음 라운드 시작 */
export function startNextRound(state: GameState, seed?: number): GameState {
  if (state.phase !== 'round_summary') {
    throw new Error('라운드 정산 단계가 아닙니다.');
  }
  return dealRound(state, seed);
}

/** 교환 확인 시 사람이 보기 편한 카드 요약 텍스트 */
export function formatReceivedExchangeSummary(state: GameState): string {
  if (!state.myReceivedExchange) return '';
  const { fromLeft, fromPartner, fromRight } = state.myReceivedExchange;
  return `좌측: ${formatCardName(fromLeft)} · 파트너: ${formatCardName(fromPartner)} · 우측: ${formatCardName(fromRight)}`;
}
