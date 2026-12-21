// 100% 티츄 공식 족보 판별, 대소 비교, 폭탄 탐지, 참새 소원 강제 검증 엔진

import type { Card, Combination } from './types';

/**
 * 선택한 카드 목록이 공식 티츄 족보에 해당하는지 판별합니다.
 * @param cards 플레이어가 선택한 카드 배열
 * @param currentCombo 현재 테이블 위 최상단 족보 (선공이면 null). 봉황 싱글 가치(+0.5)와 스트레이트 상한 계산에 사용됩니다.
 * @returns 유효한 족보면 Combination, 아니면 null
 */
export function detectCombination(
  cards: Card[],
  currentCombo: Combination | null = null,
): Combination | null {
  const n = cards.length;
  if (n === 0) return null;

  const hasDog = cards.some((c) => c.special === 'dog');
  const hasDragon = cards.some((c) => c.special === 'dragon');
  const hasMahjong = cards.some((c) => c.special === 'mahjong');
  const hasPhoenix = cards.some((c) => c.special === 'phoenix');

  // 1장 플레이 (개, 용, 봉황, 참새, 일반 싱글)
  if (n === 1) {
    const card = cards[0];
    if (card.special === 'dog') {
      return {
        type: 'dog',
        cards: [card],
        mainRank: 0,
        length: 1,
        isBomb: false,
        phoenixAsRank: null,
      };
    }
    if (card.special === 'dragon') {
      return {
        type: 'single',
        cards: [card],
        mainRank: 16,
        length: 1,
        isBomb: false,
        phoenixAsRank: null,
      };
    }
    if (card.special === 'mahjong') {
      return {
        type: 'single',
        cards: [card],
        mainRank: 1,
        length: 1,
        isBomb: false,
        phoenixAsRank: null,
      };
    }
    if (card.special === 'phoenix') {
      // 봉황 싱글 규칙: 선공 시 1.5, 후공 싱글 위에서는 이전 값 + 0.5 (단, 용 위에는 낼 수 없음)
      let mainRank = 1.5;
      if (currentCombo && currentCombo.type === 'single') {
        if (currentCombo.mainRank >= 16) {
          // 용 위에는 봉황을 낼 수 없으므로 판별은 1.5로 두되 canBeat에서 차단
          mainRank = 1.5;
        } else {
          mainRank = currentCombo.mainRank + 0.5;
        }
      }
      return {
        type: 'single',
        cards: [card],
        mainRank,
        length: 1,
        isBomb: false,
        phoenixAsRank: null,
      };
    }
    // 일반 싱글 (2~14)
    return {
      type: 'single',
      cards: [card],
      mainRank: card.rank,
      length: 1,
      isBomb: false,
      phoenixAsRank: null,
    };
  }

  // 2장 이상 조합에는 개·용을 절대 포함할 수 없음
  if (hasDog || hasDragon) return null;

  const regulars = cards.filter((c) => c.special === null);
  const rankCounts = new Map<number, number>();
  for (const c of regulars) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
  }

  // 2장: 페어 (참새 불가, 봉황 와일드카드 가능)
  if (n === 2) {
    if (hasMahjong) return null;
    if (hasPhoenix) {
      // 일반 카드 1장 + 봉황
      const r = regulars[0].rank;
      return {
        type: 'pair',
        cards: [...cards],
        mainRank: r,
        length: 2,
        isBomb: false,
        phoenixAsRank: r,
      };
    }
    if (rankCounts.size === 1) {
      const r = regulars[0].rank;
      return {
        type: 'pair',
        cards: [...cards],
        mainRank: r,
        length: 2,
        isBomb: false,
        phoenixAsRank: null,
      };
    }
    return null;
  }

  // 3장: 트리플 (참새 불가, 봉황 와일드카드 가능)
  if (n === 3) {
    if (hasMahjong) return null;
    if (rankCounts.size === 1) {
      const r = regulars[0].rank;
      return {
        type: 'triple',
        cards: [...cards],
        mainRank: r,
        length: 3,
        isBomb: false,
        phoenixAsRank: hasPhoenix ? r : null,
      };
    }
    return null;
  }

  // 4장: 포카드 폭탄 OR 2연속 페어(4장)
  if (n === 4) {
    if (hasMahjong) return null;

    // 포카드 폭탄: 봉황 없이 같은 숫자 4장
    if (!hasPhoenix && rankCounts.size === 1) {
      const r = regulars[0].rank;
      return {
        type: 'bomb_four',
        cards: [...cards],
        mainRank: r,
        length: 4,
        isBomb: true,
        phoenixAsRank: null,
      };
    }
    // 2연속 페어 확인으로 아래 로직에서 이어서 처리
  }

  // 5장: 풀하우스 체크 (참새 불가, 두 개의 서로 다른 숫자 3장 + 2장)
  if (n === 5 && !hasMahjong) {
    if (rankCounts.size === 2) {
      const entries = Array.from(rankCounts.entries()).sort((a, b) => a[0] - b[0]);
      const [[rLow, cLow], [rHigh, cHigh]] = entries;

      if (!hasPhoenix) {
        if (cLow === 3 && cHigh === 2) {
          return {
            type: 'full_house',
            cards: [...cards],
            mainRank: rLow,
            length: 5,
            isBomb: false,
            phoenixAsRank: null,
          };
        }
        if (cHigh === 3 && cLow === 2) {
          return {
            type: 'full_house',
            cards: [...cards],
            mainRank: rHigh,
            length: 5,
            isBomb: false,
            phoenixAsRank: null,
          };
        }
      } else {
        // 봉황 포함 풀하우스: (2+2+봉황 → 높은 쪽을 트리플로!) 또는 (3+1+봉황 → 1장 쪽을 페어로!)
        if (cLow === 2 && cHigh === 2) {
          return {
            type: 'full_house',
            cards: [...cards],
            mainRank: rHigh,
            length: 5,
            isBomb: false,
            phoenixAsRank: rHigh,
          };
        }
        if (cLow === 3 && cHigh === 1) {
          return {
            type: 'full_house',
            cards: [...cards],
            mainRank: rLow,
            length: 5,
            isBomb: false,
            phoenixAsRank: rHigh,
          };
        }
        if (cHigh === 3 && cLow === 1) {
          return {
            type: 'full_house',
            cards: [...cards],
            mainRank: rHigh,
            length: 5,
            isBomb: false,
            phoenixAsRank: rLow,
          };
        }
      }
    }
  }

  // 짝수 4장 이상: 연속 페어 (Steps, 참새 불가, 2~14 연속된 k개 페어)
  if (n >= 4 && n % 2 === 0 && !hasMahjong) {
    const stepsCombo = detectSteps(cards, rankCounts, hasPhoenix);
    if (stepsCombo) return stepsCombo;
  }

  // 5장 이상: 스트레이트 또는 스트레이트 플러시 폭탄
  if (n >= 5) {
    const straightCombo = detectStraightOrSFBomb(cards, hasMahjong, hasPhoenix);
    if (straightCombo) return straightCombo;
  }

  return null;
}

/** 연속 페어(계단) 판별 헬퍼 */
function detectSteps(
  cards: Card[],
  rankCounts: Map<number, number>,
  hasPhoenix: boolean,
): Combination | null {
  const pairCount = cards.length / 2;
  const ranks = Array.from(rankCounts.keys()).sort((a, b) => a - b);

  // 모든 랭크가 정확히 pairCount개여야 하고 연속되어야 함
  if (ranks.length !== pairCount) return null;

  for (let i = 1; i < ranks.length; i++) {
    if (ranks[i] !== ranks[i - 1] + 1) return null;
  }

  let phoenixRank: number | null = null;
  let singleCount = 0;

  for (const r of ranks) {
    const cnt = rankCounts.get(r) ?? 0;
    if (cnt === 2) continue;
    if (cnt === 1 && hasPhoenix) {
      singleCount++;
      phoenixRank = r;
    } else {
      return null;
    }
  }

  if (hasPhoenix && singleCount !== 1) return null;
  if (!hasPhoenix && singleCount !== 0) return null;

  return {
    type: 'steps',
    cards: [...cards],
    mainRank: ranks[ranks.length - 1],
    length: cards.length,
    isBomb: false,
    phoenixAsRank: phoenixRank,
  };
}

/** 스트레이트 및 스트레이트 플러시 폭탄 판별 헬퍼 */
function detectStraightOrSFBomb(
  cards: Card[],
  hasMahjong: boolean,
  hasPhoenix: boolean,
): Combination | null {
  const n = cards.length;
  // 스트레이트는 최대 14장 (1~14)
  if (n > 14) return null;

  // 봉황을 제외한 모든 카드의 랭크가 중복 없어야 함
  const nonPhoenix = cards.filter((c) => c.special !== 'phoenix');
  const ranks = nonPhoenix.map((c) => c.rank).sort((a, b) => a - b);

  for (let i = 1; i < ranks.length; i++) {
    if (ranks[i] === ranks[i - 1]) return null; // 중복 숫자 불가
  }

  const minRank = ranks[0];
  const maxRank = ranks[ranks.length - 1];

  if (!hasPhoenix) {
    if (maxRank - minRank + 1 !== n) return null;

    // 스트레이트 플러시 폭탄 검사: 참새 없고 모든 카드의 문양이 동일
    if (!hasMahjong) {
      const firstSuit = nonPhoenix[0].suit;
      const sameSuit = firstSuit !== null && nonPhoenix.every((c) => c.suit === firstSuit);
      if (sameSuit) {
        return {
          type: 'bomb_straight_flush',
          cards: [...cards],
          mainRank: maxRank,
          length: n,
          isBomb: true,
          phoenixAsRank: null,
        };
      }
    }

    return {
      type: 'straight',
      cards: [...cards],
      mainRank: maxRank,
      length: n,
      isBomb: false,
      phoenixAsRank: null,
    };
  }

  // 봉황 포함 스트레이트:
  // 내부 구멍이 최대 1개까지 허용되며, 구멍이 없으면 가능한 가장 높은 끝(최대 A=14)에 봉황을 배치합니다.
  const span = maxRank - minRank + 1;
  if (span > n) return null; // 구멍이 2개 이상이면 불가능

  if (span === n) {
    // 내부에 정확히 1칸 구멍이 있음 → 봉황이 그 구멍을 메움
    let missing = -1;
    const rankSet = new Set(ranks);
    for (let r = minRank; r <= maxRank; r++) {
      if (!rankSet.has(r)) {
        missing = r;
        break;
      }
    }
    return {
      type: 'straight',
      cards: [...cards],
      mainRank: maxRank,
      length: n,
      isBomb: false,
      phoenixAsRank: missing,
    };
  }

  // span === n - 1: 카드들이 이미 연속되어 있으므로 봉황을 위쪽(maxRank + 1) 또는 아래쪽(minRank - 1)에 배치
  // 공식 규칙: 봉황은 2~14만 대체 가능 (1은 대체 불가, 15도 불가)
  if (maxRank < 14) {
    return {
      type: 'straight',
      cards: [...cards],
      mainRank: maxRank + 1,
      length: n,
      isBomb: false,
      phoenixAsRank: maxRank + 1,
    };
  }
  // maxRank === 14(A)이면 아래쪽(minRank - 1)에 배치 (단, minRank - 1 >= 2여야 함)
  if (minRank - 1 >= 2) {
    return {
      type: 'straight',
      cards: [...cards],
      mainRank: 14,
      length: n,
      isBomb: false,
      phoenixAsRank: minRank - 1,
    };
  }

  return null;
}

/**
 * 후보 조합(candidate)이 현재 테이블 조합(current)을 이기고 낼 수 있는지 판별합니다.
 * @param candidate 내려고 하는 조합
 * @param current 현재 테이블 위 조합 (null이면 선공)
 */
export function canBeat(candidate: Combination, current: Combination | null): boolean {
  // 선공 (테이블이 비어 있음): 모든 유효 조합 가능 (개 포함)
  if (current === null) {
    return true;
  }

  // 개(Dog)는 선공 전용이며, 개 위에는 아무것도(폭탄 포함) 낼 수 없음
  if (candidate.type === 'dog' || current.type === 'dog') {
    return false;
  }

  // 폭탄 비교 로직
  if (candidate.isBomb) {
    if (!current.isBomb) {
      // 폭탄은 일반 조합(용 싱글 포함) 무엇이든 이김
      return true;
    }
    // 폭탄 vs 폭탄
    if (candidate.type === 'bomb_four' && current.type === 'bomb_four') {
      return candidate.mainRank > current.mainRank;
    }
    if (candidate.type === 'bomb_straight_flush' && current.type === 'bomb_four') {
      return true; // 스티플 폭탄은 모든 포카드 폭탄을 이김
    }
    if (candidate.type === 'bomb_four' && current.type === 'bomb_straight_flush') {
      return false;
    }
    // 스티플 vs 스티플: 장수가 많으면 승리, 장수가 같으면 끝 숫자가 크면 승리
    if (candidate.length !== current.length) {
      return candidate.length > current.length;
    }
    return candidate.mainRank > current.mainRank;
  }

  // 일반 조합은 폭탄을 이길 수 없음
  if (current.isBomb) {
    return false;
  }

  // 같은 족보 유형 및 같은 장수여야 비교 가능
  if (candidate.type !== current.type || candidate.length !== current.length) {
    return false;
  }

  // 싱글 예외 규칙: 용(16) 위에는 봉황을 낼 수 없음
  if (candidate.type === 'single' && candidate.cards[0].special === 'phoenix') {
    if (current.mainRank >= 16) return false;
    return true; // 용 제외한 모든 싱글(A 포함) 위에 +0.5로 낼 수 있음
  }

  return candidate.mainRank > current.mainRank;
}

/**
 * 손패에서 현재 낼 수 있는 모든 폭탄 목록을 찾습니다 (약한 폭탄부터 강한 폭탄 순).
 */
export function findAllPlayableBombs(
  hand: Card[],
  currentCombo: Combination | null,
): Combination[] {
  // 개(Dog) 위에는 폭탄을 낼 수 없음
  if (currentCombo?.type === 'dog') return [];

  const bombs: Combination[] = [];
  const regulars = hand.filter((c) => c.special === null);

  // 1) 포카드 폭탄 탐색
  const byRank = new Map<number, Card[]>();
  for (const c of regulars) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  for (const [rank, cards] of byRank.entries()) {
    if (cards.length === 4) {
      const bomb: Combination = {
        type: 'bomb_four',
        cards: [...cards],
        mainRank: rank,
        length: 4,
        isBomb: true,
        phoenixAsRank: null,
      };
      if (canBeat(bomb, currentCombo)) {
        bombs.push(bomb);
      }
    }
  }

  // 2) 스트레이트 플러시 폭탄 탐색 (5장 이상 같은 문양 연속)
  const bySuit = new Map<string, Card[]>();
  for (const c of regulars) {
    if (!c.suit) continue;
    const list = bySuit.get(c.suit) ?? [];
    list.push(c);
    bySuit.set(c.suit, list);
  }
  for (const cards of bySuit.values()) {
    const sorted = [...cards].sort((a, b) => a.rank - b.rank);
    // 연속 구간(run) 찾기
    let start = 0;
    while (start < sorted.length) {
      let end = start;
      while (end + 1 < sorted.length && sorted[end + 1].rank === sorted[end].rank + 1) {
        end++;
      }
      const runLen = end - start + 1;
      if (runLen >= 5) {
        for (let len = 5; len <= runLen; len++) {
          for (let i = start; i + len - 1 <= end; i++) {
            const slice = sorted.slice(i, i + len);
            const bomb: Combination = {
              type: 'bomb_straight_flush',
              cards: slice,
              mainRank: slice[slice.length - 1].rank,
              length: len,
              isBomb: true,
              phoenixAsRank: null,
            };
            if (canBeat(bomb, currentCombo)) {
              bombs.push(bomb);
            }
          }
        }
      }
      start = end + 1;
    }
  }

  // 약한 폭탄 → 강한 폭탄 순 정렬
  bombs.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'bomb_four' ? -1 : 1;
    if (a.length !== b.length) return a.length - b.length;
    return a.mainRank - b.mainRank;
  });

  return bombs;
}

/**
 * 특정 조합이 현재 참새 소원 숫자(wishRank)를 충족하는지 확인합니다.
 * 공식 규칙: 실제 해당 숫자의 카드가 포함되어야 합니다 (봉황은 소원 충족 불가!).
 */
export function doesPlayFulfillWish(cards: Card[], wishRank: number): boolean {
  return cards.some((c) => c.special === null && c.rank === wishRank);
}

/**
 * 손패에서 현재 테이블(currentCombo)에 합법적으로 낼 수 있는 모든 족보 후보를 생성합니다.
 * - 참새 소원 강제성 검사 및 AI 의사결정에 공통으로 사용됩니다.
 * - 동일 숫자/타입의 무의미한 문양 중복 조합을 줄여 빠르게 계산하되,
 *   스트레이트 플러시 폭탄과 소원 카드 포함 여부는 절대 누락하지 않습니다.
 */
export function generateAllLegalPlays(
  hand: Card[],
  currentCombo: Combination | null,
  requiredRank: number | null = null,
): Combination[] {
  if (currentCombo?.type === 'dog') return [];

  const results: Combination[] = [];
  const seenKeys = new Set<string>();

  const pushIfValid = (combo: Combination | null) => {
    if (!combo) return;
    if (!canBeat(combo, currentCombo)) return;
    if (requiredRank !== null && !doesPlayFulfillWish(combo.cards, requiredRank)) return;

    const key = `${combo.type}:${combo.length}:${combo.mainRank}:${combo.cards
      .map((c) => c.id)
      .sort()
      .join(',')}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      results.push(combo);
    }
  };

  // 1) 폭탄은 언제든(선공/후공 모두) 낼 수 있으므로 먼저 추가
  for (const bomb of findAllPlayableBombs(hand, currentCombo)) {
    pushIfValid(bomb);
  }

  // 현재 테이블이 폭탄이면 일반 조합은 낼 수 없음
  if (currentCombo?.isBomb) {
    return results;
  }

  const phoenix = hand.find((c) => c.special === 'phoenix') ?? null;
  const mahjong = hand.find((c) => c.special === 'mahjong') ?? null;
  const dog = hand.find((c) => c.special === 'dog') ?? null;
  const dragon = hand.find((c) => c.special === 'dragon') ?? null;
  const regulars = hand.filter((c) => c.special === null);

  // 숫자별 일반 카드 묶음
  const byRank = new Map<number, Card[]>();
  for (const c of regulars) {
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }
  const uniqueRanks = Array.from(byRank.keys()).sort((a, b) => a - b);

  // 2) 개 (선공 전용)
  if (currentCombo === null && dog) {
    pushIfValid(detectCombination([dog], null));
  }

  // 3) 싱글
  if (currentCombo === null || currentCombo.type === 'single') {
    if (mahjong) pushIfValid(detectCombination([mahjong], currentCombo));
    if (dragon) pushIfValid(detectCombination([dragon], currentCombo));
    if (phoenix) pushIfValid(detectCombination([phoenix], currentCombo));
    for (const r of uniqueRanks) {
      const cardsOfRank = byRank.get(r)!;
      // 같은 숫자의 첫 카드 1장만 싱글 대표로 추가 (성능 및 중복 방지)
      pushIfValid(detectCombination([cardsOfRank[0]], currentCombo));
    }
  }

  // 4) 페어
  if (currentCombo === null || currentCombo.type === 'pair') {
    for (const r of uniqueRanks) {
      const list = byRank.get(r)!;
      if (list.length >= 2) {
        pushIfValid(detectCombination([list[0], list[1]], currentCombo));
      }
      if (phoenix && list.length >= 1) {
        pushIfValid(detectCombination([list[0], phoenix], currentCombo));
      }
    }
  }

  // 5) 트리플
  if (currentCombo === null || currentCombo.type === 'triple') {
    for (const r of uniqueRanks) {
      const list = byRank.get(r)!;
      if (list.length >= 3) {
        pushIfValid(detectCombination([list[0], list[1], list[2]], currentCombo));
      }
      if (phoenix && list.length >= 2) {
        pushIfValid(detectCombination([list[0], list[1], phoenix], currentCombo));
      }
    }
  }

  // 6) 풀하우스
  if (currentCombo === null || currentCombo.type === 'full_house') {
    for (const rTriple of uniqueRanks) {
      const tList = byRank.get(rTriple)!;
      for (const rPair of uniqueRanks) {
        if (rTriple === rPair) continue;
        const pList = byRank.get(rPair)!;

        // 일반 3 + 2
        if (tList.length >= 3 && pList.length >= 2) {
          pushIfValid(
            detectCombination([tList[0], tList[1], tList[2], pList[0], pList[1]], currentCombo),
          );
        }
        // 봉황 활용 3 + (1+봉황)
        if (phoenix && tList.length >= 3 && pList.length >= 1) {
          pushIfValid(
            detectCombination([tList[0], tList[1], tList[2], pList[0], phoenix], currentCombo),
          );
        }
        // 봉황 활용 (2+봉황) + 2 (높은 쪽이 트리플이 되므로 rTriple > rPair일 때만 생성)
        if (phoenix && rTriple > rPair && tList.length >= 2 && pList.length >= 2) {
          pushIfValid(
            detectCombination([tList[0], tList[1], phoenix, pList[0], pList[1]], currentCombo),
          );
        }
      }
    }
  }

  // 7) 연속 페어 (Steps)
  if (currentCombo === null || currentCombo.type === 'steps') {
    const targetPairs = currentCombo ? currentCombo.length / 2 : null;
    const minPairs = targetPairs ?? 2;
    const maxPairs = targetPairs ?? Math.floor(hand.length / 2);

    for (let k = minPairs; k <= maxPairs; k++) {
      for (let start = 2; start + k - 1 <= 14; start++) {
        // 봉황 없이 k연속 페어 가능 여부
        let canWithoutPhoenix = true;
        let singleRankMissingOne: number | null = null;
        let missingCount = 0;

        for (let r = start; r < start + k; r++) {
          const cnt = byRank.get(r)?.length ?? 0;
          if (cnt >= 2) continue;
          canWithoutPhoenix = false;
          if (cnt === 1) {
            missingCount++;
            singleRankMissingOne = r;
          } else {
            missingCount += 2;
          }
        }

        if (canWithoutPhoenix) {
          const picked: Card[] = [];
          for (let r = start; r < start + k; r++) {
            const list = byRank.get(r)!;
            picked.push(list[0], list[1]);
          }
          pushIfValid(detectCombination(picked, currentCombo));
        } else if (phoenix && missingCount === 1 && singleRankMissingOne !== null) {
          const picked: Card[] = [phoenix];
          for (let r = start; r < start + k; r++) {
            const list = byRank.get(r)!;
            if (r === singleRankMissingOne) {
              picked.push(list[0]);
            } else {
              picked.push(list[0], list[1]);
            }
          }
          pushIfValid(detectCombination(picked, currentCombo));
        }
      }
    }
  }

  // 8) 스트레이트 (5장 이상, 참새 1 포함 가능, 봉황 와일드카드 가능)
  if (currentCombo === null || currentCombo.type === 'straight') {
    const targetLen = currentCombo ? currentCombo.length : null;
    const minLen = targetLen ?? 5;
    const maxLen = targetLen ?? Math.min(14, hand.length);

    // 랭크별 대표 카드 1장 맵 (참새 1 포함)
    const repByRank = new Map<number, Card>();
    if (mahjong) repByRank.set(1, mahjong);
    for (const r of uniqueRanks) {
      repByRank.set(r, byRank.get(r)![0]);
    }

    for (let len = minLen; len <= maxLen; len++) {
      for (let start = 1; start + len - 1 <= 14; start++) {
        const end = start + len - 1;
        let missingRank: number | null = null;
        let missingCount = 0;

        for (let r = start; r <= end; r++) {
          if (!repByRank.has(r)) {
            missingCount++;
            missingRank = r;
          }
        }

        if (missingCount === 0) {
          // 대표 카드로 조합 시 우연히 스티플 폭탄이 되지 않는지(일반 스트레이트인지) 확인
          const picked: Card[] = [];
          for (let r = start; r <= end; r++) {
            picked.push(repByRank.get(r)!);
          }
          // 만약 우연히 모두 같은 문양이라면, 다른 문양 카드가 있는 랭크에서 바꿔서 일반 스트레이트도 탐색
          const detected = detectCombination(picked, currentCombo);
          if (detected) {
            pushIfValid(detected);
            if (detected.type === 'bomb_straight_flush') {
              // 다른 문양 카드가 하나라도 있으면 일반 스트레이트로도 만들 수 있음
              const firstSuit = picked[0].suit;
              for (let idx = 0; idx < picked.length; idx++) {
                const alt = byRank.get(picked[idx].rank)?.find((c) => c.suit !== firstSuit);
                if (alt) {
                  const nonSf = [...picked];
                  nonSf[idx] = alt;
                  pushIfValid(detectCombination(nonSf, currentCombo));
                  break;
                }
              }
            }
          }
        } else if (phoenix && missingCount === 1 && missingRank !== null && missingRank >= 2) {
          // 봉황은 2~14만 대체 가능 (1은 대체 불가)
          const picked: Card[] = [phoenix];
          for (let r = start; r <= end; r++) {
            if (r !== missingRank) {
              picked.push(repByRank.get(r)!);
            }
          }
          pushIfValid(detectCombination(picked, currentCombo));
        }
      }
    }
  }

  return results;
}

/**
 * 현재 참새 소원(activeWish)이 활성화되어 있을 때,
 * 플레이어가 소원을 반드시 이행해야 하는 의무가 있는지 판별합니다.
 * 공식 규칙: 소원 숫자 카드를 가지고 있고, 그것을 포함해 현재 테이블을 이길 수 있는 합법 조합(폭탄 포함)이 1개라도 있으면 의무 발생!
 */
export function mustFulfillWish(
  hand: Card[],
  currentCombo: Combination | null,
  activeWish: number | null,
): boolean {
  if (activeWish === null) return false;
  const hasWishedCard = hand.some((c) => c.special === null && c.rank === activeWish);
  if (!hasWishedCard) return false;

  const fulfillingPlays = generateAllLegalPlays(hand, currentCombo, activeWish);
  return fulfillingPlays.length > 0;
}
