#!/usr/bin/env node
/**
 * Tichu Training — 대규모 로컬 AI 난이도·성향 밸런스 벤치마크 스크립트
 * - 외부 LLM/토큰을 전혀 사용하지 않고 순수 CPU로 수천 판(1000점 매치)을 자동 실행합니다.
 * - 동일 카드 배분 시드로 좌석을 맞바꾸는 '미러 매치(Paired Seeds)' 방식을 적용해
 *   패 운(분산)을 상쇄하고 순수 난이도·성향 차이만 정밀하게 측정합니다.
 *
 * 실행 방법:
 *   npm run benchmark           # 기본 200매치/대진 (총 2,400매치)
 *   npm run benchmark -- 100    # 대진당 100매치(짝수 권장)로 빠르게 실행
 */

import {
  buildAiView,
  decideAiBombInterrupt,
  decideDragonGiftRecipient,
  decideExchange,
  decideGrandTichu,
  decideSmallTichu,
  decideTurnAction,
} from '../src/engine/ai';
import { generateAllLegalPlays, mustFulfillWish } from '../src/engine/combos';
import {
  ALL_SEATS,
  createMatch,
  declareGrandTichu,
  declareSmallTichu,
  passTurn,
  playCards,
  resolveDragonGift,
  startNextRound,
  submitAllExchanges,
} from '../src/engine/game';
import type { Difficulty, GameState, PlayStyle, Seat } from '../src/engine/types';

interface TeamSpec {
  label: string;
  diff: Difficulty;
  style: PlayStyle;
}

interface TeamMetrics {
  matchesWon: number;
  totalScore: number;
  oneTwos: number;
  grandAttempts: number;
  grandSuccess: number;
  smallAttempts: number;
  smallSuccess: number;
  bombsUsed: number;
  interruptBombs: number;
  followTurns: number;
  passes: number;
  choiceFollowTurns: number;
  choicePasses: number;
  totalLeads: number;
  multiCardLeads: number;
  dogPlays: number;
}

interface MatchupResult {
  name: string;
  teamA: TeamSpec;
  teamB: TeamSpec;
  matches: number;
  rounds: number;
  metricsA: TeamMetrics;
  metricsB: TeamMetrics;
}

function emptyMetrics(): TeamMetrics {
  return {
    matchesWon: 0,
    totalScore: 0,
    oneTwos: 0,
    grandAttempts: 0,
    grandSuccess: 0,
    smallAttempts: 0,
    smallSuccess: 0,
    bombsUsed: 0,
    interruptBombs: 0,
    followTurns: 0,
    passes: 0,
    choiceFollowTurns: 0,
    choicePasses: 0,
    totalLeads: 0,
    multiCardLeads: 0,
    dogPlays: 0,
  };
}

/** 4개 좌석의 (난이도, 성향) 설정에 따라 1000점 매치 1판을 끝까지 시뮬레이션 */
function simulateMatch(
  ourSpec: TeamSpec,
  oppSpec: TeamSpec,
  baseSeed: number,
  ourMetrics: TeamMetrics,
  oppMetrics: TeamMetrics,
): number {
  const seatSpec: Record<Seat, TeamSpec> = {
    0: ourSpec,
    2: ourSpec,
    1: oppSpec,
    3: oppSpec,
  };
  const metricForSeat = (seat: Seat) => (seat === 0 || seat === 2 ? ourMetrics : oppMetrics);

  let s: GameState = createMatch(
    { 1: oppSpec.diff, 2: ourSpec.diff, 3: oppSpec.diff },
    baseSeed,
    { 1: oppSpec.style, 2: ourSpec.style, 3: oppSpec.style },
  );

  let rounds = 0;

  while (s.phase !== 'match_over') {
    rounds++;
    if (rounds > 80) {
      throw new Error(`비정상 매치 길이 초과 (seed=${baseSeed})`);
    }

    // 1) 8장 선배분 → 라지 티츄 결정
    for (const seat of ALL_SEATS) {
      const sp = seatSpec[seat];
      const wantsGrand = decideGrandTichu(buildAiView(s, seat, sp.diff, sp.style));
      s = declareGrandTichu(s, seat, wantsGrand);
    }

    // 2) 3장 동시 교환
    const selections = {
      0: decideExchange(buildAiView(s, 0, seatSpec[0].diff, seatSpec[0].style)),
      1: decideExchange(buildAiView(s, 1, seatSpec[1].diff, seatSpec[1].style)),
      2: decideExchange(buildAiView(s, 2, seatSpec[2].diff, seatSpec[2].style)),
      3: decideExchange(buildAiView(s, 3, seatSpec[3].diff, seatSpec[3].style)),
    };
    s = submitAllExchanges(s, selections, true);

    // 3) 본 게임 루프
    let steps = 0;
    while (s.phase === 'playing' || s.phase === 'dragon_gift') {
      steps++;
      if (steps > 450) {
        throw new Error(`무한 루프 감지 (seed=${baseSeed}, round=${rounds})`);
      }

      if (s.phase === 'dragon_gift' && s.pendingDragonGift) {
        const winner = s.pendingDragonGift.winner;
        const sp = seatSpec[winner];
        const recipient = decideDragonGiftRecipient(buildAiView(s, winner, sp.diff, sp.style));
        s = resolveDragonGift(s, recipient);
        continue;
      }

      // 스몰 티츄 선언 판단
      for (const seat of ALL_SEATS) {
        const sp = seatSpec[seat];
        if (decideSmallTichu(s, seat, sp.diff, sp.style)) {
          s = declareSmallTichu(s, seat);
        }
      }

      // 비차례 폭탄 끼어들기 판단
      let bombed = false;
      if (s.trick.currentCombo && s.trick.currentCombo.type !== 'dog') {
        for (const seat of ALL_SEATS) {
          if (seat === s.currentTurn || s.hands[seat].length === 0) continue;
          const sp = seatSpec[seat];
          const bomb = decideAiBombInterrupt(buildAiView(s, seat, sp.diff, sp.style));
          if (bomb) {
            metricForSeat(seat).interruptBombs++;
            s = playCards(s, seat, bomb.cards.map((c) => c.id));
            bombed = true;
            break;
          }
        }
      }
      if (bombed) continue;

      // 현재 턴 플레이어 행동
      const turnSeat = s.currentTurn;
      const sp = seatSpec[turnSeat];
      const m = metricForSeat(turnSeat);
      const isFollow = s.trick.currentCombo !== null;
      let hadFollowChoice = false;
      if (isFollow) {
        m.followTurns++;
        const wishObl = mustFulfillWish(s.hands[turnSeat], s.trick.currentCombo, s.activeWish);
        if (!wishObl) {
          const legal = generateAllLegalPlays(s.hands[turnSeat], s.trick.currentCombo, null);
          if (legal.length > 0) {
            hadFollowChoice = true;
            m.choiceFollowTurns++;
          }
        }
      } else {
        m.totalLeads++;
      }

      const decision = decideTurnAction(buildAiView(s, turnSeat, sp.diff, sp.style));
      if (decision.action === 'pass') {
        m.passes++;
        if (hadFollowChoice) m.choicePasses++;
        s = passTurn(s, turnSeat);
      } else {
        if (!isFollow && (decision.cardIds?.length ?? 0) >= 2) {
          m.multiCardLeads++;
        }
        if (decision.cardIds?.length === 1 && decision.cardIds[0] === 'special-dog') {
          m.dogPlays++;
        }
        s = playCards(s, turnSeat, decision.cardIds!, { wishRank: decision.wishRank });
      }
    }

    // 라운드 정산 지표 수집
    const bd = s.lastRoundBreakdown!;
    if (bd.oneTwoTeam === 'our') ourMetrics.oneTwos++;
    else if (bd.oneTwoTeam === 'opp') oppMetrics.oneTwos++;

    ourMetrics.bombsUsed += bd.bombsUsed.our;
    oppMetrics.bombsUsed += bd.bombsUsed.opp;

    for (const adj of bd.tichuAdjustments) {
      const m = adj.team === 'our' ? ourMetrics : oppMetrics;
      if (adj.call === 'grand') {
        m.grandAttempts++;
        if (adj.success) m.grandSuccess++;
      } else {
        m.smallAttempts++;
        if (adj.success) m.smallSuccess++;
      }
    }

    if (s.phase === 'round_summary') {
      s = startNextRound(s, baseSeed + rounds * 997);
    }
  }

  ourMetrics.totalScore += s.scores.our;
  oppMetrics.totalScore += s.scores.opp;
  if (s.matchWinner === 'our') ourMetrics.matchesWon++;
  else oppMetrics.matchesWon++;

  return rounds;
}

/** 동일 시드 미러 매치로 대진 실행 (pairs * 2 매치 수행) */
function runMatchup(
  name: string,
  teamA: TeamSpec,
  teamB: TeamSpec,
  totalMatches: number,
  seedOffset: number,
): MatchupResult {
  const pairs = Math.max(1, Math.floor(totalMatches / 2));
  const metricsA = emptyMetrics();
  const metricsB = emptyMetrics();
  let totalRounds = 0;

  for (let p = 0; p < pairs; p++) {
    const seed = seedOffset + p * 10007;
    // 정방향: A=our(0,2), B=opp(1,3)
    totalRounds += simulateMatch(teamA, teamB, seed, metricsA, metricsB);
    // 미러 반전: B=our(0,2), A=opp(1,3) (동일 시드로 패 운 상쇄!)
    totalRounds += simulateMatch(teamB, teamA, seed, metricsB, metricsA);
  }

  return {
    name,
    teamA,
    teamB,
    matches: pairs * 2,
    rounds: totalRounds,
    metricsA,
    metricsB,
  };
}

function pct(num: number, den: number): string {
  if (den === 0) return '-';
  return `${((num / den) * 100).toFixed(1)}%`;
}

function printSection(title: string, results: MatchupResult[]) {
  console.log(`\n==================== ${title} ====================`);
  for (const r of results) {
    const winRateA = (r.metricsA.matchesWon / r.matches) * 100;
    const se = Math.sqrt((winRateA * (100 - winRateA)) / r.matches);
    const ci95 = 1.96 * se;
    const avgMargin = (r.metricsA.totalScore - r.metricsB.totalScore) / r.matches;
    const tichuA = r.metricsA.grandAttempts + r.metricsA.smallAttempts;
    const tichuOkA = r.metricsA.grandSuccess + r.metricsA.smallSuccess;
    const tichuB = r.metricsB.grandAttempts + r.metricsB.smallAttempts;
    const tichuOkB = r.metricsB.grandSuccess + r.metricsB.smallSuccess;

    console.log(
      `\n[${r.name}] (${r.matches}매치 / ${r.rounds}라운드)`,
    );
    console.log(
      `  승률: ${r.teamA.label} ${winRateA.toFixed(1)}% (±${ci95.toFixed(1)}%) vs ${r.teamB.label} ${(100 - winRateA).toFixed(1)}% | 평균 점수차: ${avgMargin >= 0 ? '+' : ''}${avgMargin.toFixed(1)}점`,
    );
    console.log(
      `  ${r.teamA.label}: 원투 ${pct(r.metricsA.oneTwos, r.rounds)} | 티츄 ${pct(tichuA, r.rounds)}(성공 ${pct(tichuOkA, tichuA)}; 라지 ${r.metricsA.grandSuccess}/${r.metricsA.grandAttempts}, 스몰 ${r.metricsA.smallSuccess}/${r.metricsA.smallAttempts}) | 기습폭탄 ${(r.metricsA.interruptBombs / r.rounds * 100).toFixed(1)}/100R | 선택패스율 ${pct(r.metricsA.choicePasses, r.metricsA.choiceFollowTurns)} | 다장선공 ${pct(r.metricsA.multiCardLeads, r.metricsA.totalLeads)} | 개 ${r.metricsA.dogPlays}회`,
    );
    console.log(
      `  ${r.teamB.label}: 원투 ${pct(r.metricsB.oneTwos, r.rounds)} | 티츄 ${pct(tichuB, r.rounds)}(성공 ${pct(tichuOkB, tichuB)}; 라지 ${r.metricsB.grandSuccess}/${r.metricsB.grandAttempts}, 스몰 ${r.metricsB.smallSuccess}/${r.metricsB.smallAttempts}) | 기습폭탄 ${(r.metricsB.interruptBombs / r.rounds * 100).toFixed(1)}/100R | 선택패스율 ${pct(r.metricsB.choicePasses, r.metricsB.choiceFollowTurns)} | 다장선공 ${pct(r.metricsB.multiCardLeads, r.metricsB.totalLeads)} | 개 ${r.metricsB.dogPlays}회`,
    );
  }
}

function main() {
  const argMatches = Number(process.argv[2]);
  const matchesPerMatchup =
    Number.isFinite(argMatches) && argMatches >= 2 ? Math.floor(argMatches / 2) * 2 : 200;
  const argSeedOffset = Number(process.argv[3]);
  const seedOffset =
    Number.isFinite(argSeedOffset) && argSeedOffset >= 0 ? Math.floor(argSeedOffset) : 0;

  const t0 = Date.now();
  console.log(
    `Tichu Training AI 벤치마크 시작 (대진당 ${matchesPerMatchup}매치 미러 시뮬레이션${seedOffset > 0 ? `, 시드 오프셋 +${seedOffset}` : ''})...`,
  );

  const spec = (diff: Difficulty, style: PlayStyle): TeamSpec => {
    const dKo = diff === 'hard' ? '숙련' : diff === 'normal' ? '보통' : '입문';
    const sKo = style === 'aggressive' ? '공격' : style === 'defensive' ? '수비' : '균형';
    return { label: `${dKo}·${sKo}`, diff, style };
  };

  // 1. 순수 난이도 검증 (동일 균형 성향)
  const diffResults = [
    runMatchup('난이도: 숙련 vs 보통', spec('hard', 'balanced'), spec('normal', 'balanced'), matchesPerMatchup, 100000 + seedOffset),
    runMatchup('난이도: 보통 vs 입문', spec('normal', 'balanced'), spec('beginner', 'balanced'), matchesPerMatchup, 200000 + seedOffset),
    runMatchup('난이도: 숙련 vs 입문', spec('hard', 'balanced'), spec('beginner', 'balanced'), matchesPerMatchup, 300000 + seedOffset),
  ];

  // 2. 성향 밸런스 & 개성 검증 (숙련 난이도 고정)
  const styleHardResults = [
    runMatchup('성향(숙련): 공격 vs 균형', spec('hard', 'aggressive'), spec('hard', 'balanced'), matchesPerMatchup, 400000 + seedOffset),
    runMatchup('성향(숙련): 수비 vs 균형', spec('hard', 'defensive'), spec('hard', 'balanced'), matchesPerMatchup, 500000 + seedOffset),
    runMatchup('성향(숙련): 공격 vs 수비', spec('hard', 'aggressive'), spec('hard', 'defensive'), matchesPerMatchup, 600000 + seedOffset),
  ];

  // 3. 성향 밸런스 검증 (보통 난이도 고정)
  const styleNormalResults = [
    runMatchup('성향(보통): 공격 vs 균형', spec('normal', 'aggressive'), spec('normal', 'balanced'), matchesPerMatchup, 700000 + seedOffset),
    runMatchup('성향(보통): 수비 vs 균형', spec('normal', 'defensive'), spec('normal', 'balanced'), matchesPerMatchup, 800000 + seedOffset),
    runMatchup('성향(보통): 공격 vs 수비', spec('normal', 'aggressive'), spec('normal', 'defensive'), matchesPerMatchup, 900000 + seedOffset),
  ];

  // 4. 성향 밸런스 & 과잉패스 해소 검증 (입문 난이도 고정)
  const styleBeginnerResults = [
    runMatchup('성향(입문): 수비 vs 균형', spec('beginner', 'defensive'), spec('beginner', 'balanced'), matchesPerMatchup, 1300000 + seedOffset),
    runMatchup('성향(입문): 공격 vs 수비', spec('beginner', 'aggressive'), spec('beginner', 'defensive'), matchesPerMatchup, 1400000 + seedOffset),
  ];

  // 5. 난이도 × 성향 교차(역전 여부) 검증
  const crossResults = [
    runMatchup('교차: 숙련·수비 vs 보통·공격', spec('hard', 'defensive'), spec('normal', 'aggressive'), matchesPerMatchup, 1000000 + seedOffset),
    runMatchup('교차: 숙련·공격 vs 보통·수비', spec('hard', 'aggressive'), spec('normal', 'defensive'), matchesPerMatchup, 1100000 + seedOffset),
    runMatchup('교차: 보통·수비 vs 입문·공격', spec('normal', 'defensive'), spec('beginner', 'aggressive'), matchesPerMatchup, 1200000 + seedOffset),
  ];

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);
  const all = [
    ...diffResults,
    ...styleHardResults,
    ...styleNormalResults,
    ...styleBeginnerResults,
    ...crossResults,
  ];
  const totalMatches = all.reduce((sum, r) => sum + r.matches, 0);
  const totalRounds = all.reduce((sum, r) => sum + r.rounds, 0);

  printSection('1. 순수 난이도 검증 (동일 균형 성향)', diffResults);
  printSection('2. 성향 밸런스 & 개성 검증 (숙련)', styleHardResults);
  printSection('3. 성향 밸런스 & 개성 검증 (보통)', styleNormalResults);
  printSection('4. 성향 밸런스 & 과잉패스 해소 검증 (입문)', styleBeginnerResults);
  printSection('5. 난이도 × 성향 교차 검증', crossResults);

  console.log(
    `\n완료: 총 ${totalMatches.toLocaleString()}매치 (${totalRounds.toLocaleString()}라운드) 소요 시간 ${elapsedSec}초`,
  );
}

main();
