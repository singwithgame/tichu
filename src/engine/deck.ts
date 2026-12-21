// 56장 티츄 덱 생성, 셔플, 정렬, 점수 계산 유틸리티

import type { Card, Seat, Suit, Team } from './types';

export const SUITS: readonly Suit[] = ['jade', 'sword', 'pagoda', 'star'] as const;

export const SUIT_ORDER: Record<Suit, number> = {
  jade: 0,
  sword: 1,
  pagoda: 2,
  star: 3,
};

export const SUIT_LABELS_KO: Record<Suit, string> = {
  jade: '옥',
  sword: '검',
  pagoda: '탑',
  star: '별',
};

export const SEAT_NAMES_KO: Record<Seat, string> = {
  0: '나',
  1: '오른쪽 상대',
  2: '파트너',
  3: '왼쪽 상대',
};

/** 좌석이 속한 팀 반환 (0, 2 = 우리 팀 / 1, 3 = 상대 팀) */
export function getTeam(seat: Seat): Team {
  return seat === 0 || seat === 2 ? 'our' : 'opp';
}

/** 파트너 좌석 반환 */
export function getPartner(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

/** 반시계 기준 오른쪽(다음 차례) 좌석 */
export function getRightSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

/** 반시계 기준 왼쪽(이전 차례) 좌석 */
export function getLeftSeat(seat: Seat): Seat {
  return ((seat + 3) % 4) as Seat;
}

/** 두 상대 좌석 반환 */
export function getOpponents(seat: Seat): [Seat, Seat] {
  return [getRightSeat(seat), getLeftSeat(seat)];
}

/** 공식 56장 티츄 덱 생성 */
export function createDeck(): Card[] {
  const deck: Card[] = [];

  // 4개 문양 × 2~A (52장)
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        special: null,
      });
    }
  }

  // 특수 카드 4장
  deck.push(
    { id: 'special-dog', suit: null, rank: 0, special: 'dog' },
    { id: 'special-mahjong', suit: null, rank: 1, special: 'mahjong' },
    { id: 'special-phoenix', suit: null, rank: 15, special: 'phoenix' },
    { id: 'special-dragon', suit: null, rank: 16, special: 'dragon' },
  );

  return deck;
}

/**
 * 시드 기반 결정론적 난수 생성기 (Mulberry32)
 * 자동화 테스트와 재현 가능한 디버깅을 위해 선택적 시드를 지원합니다.
 */
export function createRng(seed?: number): () => number {
  if (seed === undefined) {
    return () => Math.random();
  }
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 피셔-예이츠(Fisher-Yates) 공정 셔플 */
export function shuffleDeck(deck: Card[], rng: () => number = Math.random): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** 카드 1장의 점수 값 (5=+5, 10=+10, K=+10, 용=+25, 봉황=-25) */
export function getCardPoints(card: Card): number {
  if (card.special === 'dragon') return 25;
  if (card.special === 'phoenix') return -25;
  if (card.special !== null) return 0;
  if (card.rank === 5) return 5;
  if (card.rank === 10 || card.rank === 13) return 10;
  return 0;
}

/** 카드 묶음의 점수 합계 계산 */
export function sumCardPoints(cards: Card[]): number {
  return cards.reduce((acc, c) => acc + getCardPoints(c), 0);
}

/**
 * 카드 손패 정렬:
 * 기본 오름차순 (개 → 참새 → 2~A → 봉황 → 용), 같은 숫자끼리는 문양 순서대로 정렬합니다.
 */
export function sortCards(cards: Card[], descending = false): Card[] {
  return [...cards].sort((a, b) => {
    const rankDiff = descending ? b.rank - a.rank : a.rank - b.rank;
    if (rankDiff !== 0) return rankDiff;
    const suitA = a.suit ? SUIT_ORDER[a.suit] : -1;
    const suitB = b.suit ? SUIT_ORDER[b.suit] : -1;
    return suitA - suitB;
  });
}

/** 숫자 랭크를 표시용 문자로 변환 (예: 11 → 'J', 14 → 'A') */
export function formatRank(rank: number): string {
  switch (rank) {
    case 0:
      return '개';
    case 1:
      return '참새';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    case 14:
      return 'A';
    case 15:
      return '봉황';
    case 16:
      return '용';
    default:
      return String(rank);
  }
}

/** 카드 1장의 읽기 쉬운 한국어 이름 */
export function formatCardName(card: Card): string {
  if (card.special === 'dog') return '개';
  if (card.special === 'mahjong') return '참새';
  if (card.special === 'phoenix') return '봉황';
  if (card.special === 'dragon') return '용';
  const suitLabel = card.suit ? SUIT_LABELS_KO[card.suit] : '';
  return `${suitLabel} ${formatRank(card.rank)}`;
}

/** 족보 이름 한국어 표기 */
export function formatComboLabel(type: string, mainRank: number, length: number): string {
  switch (type) {
    case 'dog':
      return '개 (파트너에게 선 넘기기)';
    case 'single':
      if (mainRank === 16) return '용 (싱글)';
      if (mainRank === 1) return '참새 (싱글)';
      if (mainRank % 1 !== 0) return `봉황 (${mainRank})`;
      return `${formatRank(mainRank)} 싱글`;
    case 'pair':
      return `${formatRank(mainRank)} 페어`;
    case 'steps':
      return `${length / 2}연속 페어 (~${formatRank(mainRank)})`;
    case 'triple':
      return `${formatRank(mainRank)} 트리플`;
    case 'full_house':
      return `${formatRank(mainRank)} 풀하우스`;
    case 'straight':
      return `${length}장 스트레이트 (~${formatRank(mainRank)})`;
    case 'bomb_four':
      return `${formatRank(mainRank)} 포카드 폭탄!`;
    case 'bomb_straight_flush':
      return `${length}장 스트레이트 플러시 폭탄!`;
    default:
      return '';
  }
}
