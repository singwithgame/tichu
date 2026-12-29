import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BarChart3,
  ChevronDown,
  Flame,
  Home,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  buildAiView,
  decideAiBombInterrupt,
  decideDragonGiftRecipient,
  decideExchange,
  decideGrandTichu,
  decideSmallTichu,
  decideTurnAction,
} from '../engine/ai';
import { detectCombination, findAllPlayableBombs, mustFulfillWish } from '../engine/combos';
import {
  formatComboLabel,
  formatRank,
  getTeam,
  SEAT_NAMES_KO,
  sortCards,
  sumCardPoints,
} from '../engine/deck';
import {
  ALL_SEATS,
  beginPlayAfterExchange,
  canDeclareSmallTichu,
  declareGrandTichu,
  declareSmallTichu,
  passTurn,
  playCards,
  resolveDragonGift,
  selectWish,
  startNextRound,
  submitAllExchanges,
  TARGET_MATCH_SCORE,
  validatePass,
  validatePlay,
} from '../engine/game';
import type {
  Card,
  Combination,
  Difficulty,
  ExchangeSelection,
  GameState,
  PlayStyle,
  Seat,
} from '../engine/types';
import { soundEngine } from '../utils/sound';
import { getCardAssetDir } from '../utils/storage';
import type { UserPreferences } from '../utils/storage';
import { CardView } from './CardView';
import { ModalDialog } from './ModalDialog';
import { RoundScoreTable, ScoreHistoryModal } from './RoundScoreTable';

interface GameTableProps {
  game: GameState;
  prefs: UserPreferences;
  onUpdateGame: (next: GameState) => void;
  onStartNewMatch: () => void;
  onReturnHome: () => void;
  onOpenSettings: () => void;
  onOpenStats: () => void;
}

const DIFF_LABEL_KO: Record<Difficulty, string> = {
  beginner: '입문',
  normal: '보통',
  hard: '숙련',
};

const STYLE_LABEL_KO: Record<PlayStyle, string> = {
  aggressive: '공격',
  balanced: '균형',
  defensive: '수비',
};

const WISH_RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

const BOMB_WINDOW_MS = 2800;

type ExchangeSlotKey = 'left' | 'partner' | 'right';

export function GameTable({
  game,
  prefs,
  onUpdateGame,
  onStartNewMatch,
  onReturnHome,
  onOpenSettings,
  onOpenStats,
}: GameTableProps) {
  const base = import.meta.env.BASE_URL;
  const cardDir = getCardAssetDir(prefs.cardTheme);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortDesc, setSortDesc] = useState(false);
  const [scoreHistoryOpen, setScoreHistoryOpen] = useState(false);
  const [pendingTichuConfirm, setPendingTichuConfirm] = useState<'small' | 'grand' | null>(null);
  // 라운드 종료 시 정산 모달을 바로 띄우지 않고, 마지막 플레이·등수·남은 패를 먼저 확인한 뒤 사용자가 버튼을 눌러 열도록 관리
  const [openedSummaryKey, setOpenedSummaryKey] = useState<string | null>(null);
  const prevMyTurnRef = useRef(false);

  const currentRoundKey = `${game.matchId}-${game.roundNumber}`;
  const isRoundEnded = game.phase === 'round_summary' || game.phase === 'match_over';
  const isSummaryModalOpen =
    isRoundEnded && game.lastRoundBreakdown !== null && openedSummaryKey === currentRoundKey;
  const isRoundEndReview = isRoundEnded && !isSummaryModalOpen;

  // 교환 슬롯 상태 (좌측 상대 / 파트너 / 우측 상대)
  const [exchangeSlots, setExchangeSlots] = useState<Record<ExchangeSlotKey, Card | null>>({
    left: null,
    partner: null,
    right: null,
  });
  const [activeSlot, setActiveSlot] = useState<ExchangeSlotKey>('left');

  // 스마트 폭탄 끼어들기 대기 상태: 이미 넘기기를 누르거나 시간이 만료된 트릭 키 기록
  const [dismissedBombKey, setDismissedBombKey] = useState<string>('');

  // 손패 정렬
  const myHand = useMemo(
    () => sortCards(game.hands[0], sortDesc),
    [game.hands, sortDesc],
  );

  // 손패가 바뀌면 더 이상 존재하지 않는 선택 ID 정리
  useEffect(() => {
    const validIds = new Set(game.hands[0].map((c) => c.id));
    setSelectedIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [game.hands]);

  // 라운드/단계 변경 시 교환 슬롯 초기화
  useEffect(() => {
    if (game.phase !== 'exchange') {
      setExchangeSlots({ left: null, partner: null, right: null });
      setActiveSlot('left');
    }
    if (game.phase !== 'playing') {
      setSelectedIds([]);
      setDismissedBombKey('');
    }
    setPendingTichuConfirm(null);
  }, [game.phase, game.roundNumber]);

  // 내 차례가 되었을 때 또렷한 알림 효과음 재생 (차례가 새로 돌아올 때 1회만 재생)
  const isNowMyTurn =
    game.phase === 'playing' && game.currentTurn === 0 && game.hands[0].length > 0;
  useEffect(() => {
    if (!prevMyTurnRef.current && isNowMyTurn) {
      soundEngine.playMyTurn();
    }
    prevMyTurnRef.current = isNowMyTurn;
  }, [isNowMyTurn]);

  // 현재 내가 낼 수 있는 폭탄 목록 (스마트 폭탄 끼어들기용)
  const playableUserBombs = useMemo<Combination[]>(() => {
    if (game.phase !== 'playing' || game.hands[0].length === 0) return [];
    if (!game.trick.currentCombo || game.trick.currentCombo.type === 'dog') return [];
    return findAllPlayableBombs(game.hands[0], game.trick.currentCombo);
  }, [game.phase, game.hands, game.trick.currentCombo]);

  // 스마트 폭탄 끼어들기 키 (상대편이 새 카드를 냈을 때 한 번 2.8초 대기창 오픈)
  const currentBombPlayKey =
    game.phase === 'playing' &&
    game.trick.currentCombo !== null &&
    game.trick.currentCombo.type !== 'dog' &&
    game.trick.lastPlayer !== null
      ? `${game.roundNumber}-${game.trick.history.length}-${game.trick.lastPlayer}`
      : '';

  const shouldOfferSmartBombPause =
    game.phase === 'playing' &&
    game.currentTurn !== 0 &&
    game.trick.lastPlayer !== 0 &&
    game.trick.lastPlayer !== 2 &&
    playableUserBombs.length > 0 &&
    currentBombPlayKey !== '' &&
    dismissedBombKey !== currentBombPlayKey;

  // 스마트 폭탄 2.8초 자동 만료 타이머
  useEffect(() => {
    if (!shouldOfferSmartBombPause) return;
    const keySnapshot = currentBombPlayKey;
    const timer = window.setTimeout(() => {
      setDismissedBombKey(keySnapshot);
    }, BOMB_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [shouldOfferSmartBombPause, currentBombPlayKey]);

  // AI 자동 턴 진행 스케줄러 (사용자가 설정한 트릭 진행 대기 시간 prefs.aiDelayMs 반영)
  useEffect(() => {
    const delayMs = prefs.aiDelayMs;

    // 용 양도를 AI가 수행해야 하는 경우
    if (game.phase === 'dragon_gift' && game.pendingDragonGift && game.pendingDragonGift.winner !== 0) {
      const winner = game.pendingDragonGift.winner;
      const timer = window.setTimeout(() => {
        const recipient = decideDragonGiftRecipient(buildAiView(game, winner));
        const next = resolveDragonGift(game, recipient);
        soundEngine.playTrickWin();
        onUpdateGame(next);
      }, delayMs);
      return () => window.clearTimeout(timer);
    }

    if (game.phase !== 'playing') return;
    if (game.currentTurn === 0) return;
    if (shouldOfferSmartBombPause) return;

    const timer = window.setTimeout(() => {
      const seat = game.currentTurn;

      // 1) 현재 턴 AI가 첫 카드 내기 전 스몰 티츄를 선언할지 판단
      if (decideSmallTichu(game, seat)) {
        soundEngine.playTichuCall();
        onUpdateGame(declareSmallTichu(game, seat));
        return;
      }

      // 2) 다른 AI 좌석의 비차례 폭탄 끼어들기 판단
      if (game.trick.currentCombo && game.trick.currentCombo.type !== 'dog') {
        for (const otherSeat of [1, 2, 3] as const) {
          if (otherSeat === seat || game.hands[otherSeat].length === 0) continue;
          const bomb = decideAiBombInterrupt(buildAiView(game, otherSeat));
          if (bomb) {
            soundEngine.playBomb();
            onUpdateGame(playCards(game, otherSeat, bomb.cards.map((c) => c.id)));
            return;
          }
        }
      }

      // 3) 현재 턴 AI의 플레이 또는 패스 실행
      const decision = decideTurnAction(buildAiView(game, seat));
      if (decision.action === 'pass') {
        const next = passTurn(game, seat);
        if (next.trick.currentCombo === null) {
          soundEngine.playTrickWin();
        } else {
          soundEngine.playPass();
        }
        onUpdateGame(next);
      } else {
        const next = playCards(game, seat, decision.cardIds!, {
          wishRank: decision.wishRank,
        });
        if (next.trick.currentCombo?.isBomb) {
          soundEngine.playBomb();
        } else {
          soundEngine.playCard();
        }
        if (next.phase === 'round_summary' || next.phase === 'match_over') {
          if (
            next.lastRoundBreakdown &&
            next.lastRoundBreakdown.roundTotal.our > next.lastRoundBreakdown.roundTotal.opp
          ) {
            soundEngine.playVictory();
          }
        }
        onUpdateGame(next);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [game, prefs.aiDelayMs, shouldOfferSmartBombPause, onUpdateGame]);

  // 현재 선택한 카드 조합 검증 (실시간 족보 피드백)
  const playValidation = useMemo(() => {
    if (game.phase !== 'playing' || selectedIds.length === 0) return null;
    return validatePlay(game, 0, selectedIds);
  }, [game, selectedIds]);

  const detectedPreview = useMemo(() => {
    if (selectedIds.length === 0) return null;
    const picked = myHand.filter((c) => selectedIds.includes(c.id));
    return detectCombination(picked, game.trick.currentCombo);
  }, [myHand, selectedIds, game.trick.currentCombo]);

  const passValidation = useMemo(() => validatePass(game, 0), [game]);
  const userWishObligated = useMemo(
    () =>
      game.phase === 'playing' &&
      game.currentTurn === 0 &&
      mustFulfillWish(game.hands[0], game.trick.currentCombo, game.activeWish),
    [game.phase, game.currentTurn, game.hands, game.trick.currentCombo, game.activeWish],
  );
  const userCanSmallTichu = canDeclareSmallTichu(game, 0);

  // ----- 이벤트 핸들러 -----

  const handleGrandTichuDecision = (wantsGrand: boolean) => {
    let next = declareGrandTichu(game, 0, wantsGrand);
    let anyGrand = wantsGrand;
    for (const aiSeat of [1, 2, 3] as const) {
      const aiWants = decideGrandTichu(buildAiView(next, aiSeat));
      if (aiWants) anyGrand = true;
      next = declareGrandTichu(next, aiSeat, aiWants);
    }
    if (anyGrand) {
      soundEngine.playTichuCall();
    } else {
      soundEngine.playCard();
    }
    onUpdateGame(next);
  };

  const handleExchangeCardTap = (card: Card) => {
    soundEngine.playSelect();

    const existingSlot = (['left', 'partner', 'right'] as ExchangeSlotKey[]).find(
      (k) => exchangeSlots[k]?.id === card.id,
    );
    if (existingSlot) {
      setExchangeSlots((prev) => ({ ...prev, [existingSlot]: null }));
      setActiveSlot(existingSlot);
      return;
    }

    const targetSlot: ExchangeSlotKey =
      exchangeSlots[activeSlot] === null
        ? activeSlot
        : (['left', 'partner', 'right'] as ExchangeSlotKey[]).find(
            (k) => exchangeSlots[k] === null,
          ) ?? activeSlot;

    const updated = { ...exchangeSlots, [targetSlot]: card };
    setExchangeSlots(updated);

    const nextEmpty = (['left', 'partner', 'right'] as ExchangeSlotKey[]).find(
      (k) => updated[k] === null,
    );
    if (nextEmpty) {
      setActiveSlot(nextEmpty);
    }
  };

  const handleConfirmExchange = () => {
    if (!exchangeSlots.left || !exchangeSlots.partner || !exchangeSlots.right) return;
    const mySelection: ExchangeSelection = {
      toLeft: exchangeSlots.left,
      toPartner: exchangeSlots.partner,
      toRight: exchangeSlots.right,
    };
    const selections: Record<Seat, ExchangeSelection> = {
      0: mySelection,
      1: decideExchange(buildAiView(game, 1)),
      2: decideExchange(buildAiView(game, 2)),
      3: decideExchange(buildAiView(game, 3)),
    };
    soundEngine.playCard();
    onUpdateGame(submitAllExchanges(game, selections));
  };

  const handleBeginPlayAfterReview = () => {
    soundEngine.playSelect();
    onUpdateGame(beginPlayAfterExchange(game));
  };

  const handleDeclareSmallTichu = () => {
    if (!userCanSmallTichu) return;
    soundEngine.playTichuCall();
    onUpdateGame(declareSmallTichu(game, 0));
  };

  const handleCardTogglePlay = (card: Card) => {
    if (game.phase === 'exchange') {
      handleExchangeCardTap(card);
      return;
    }
    if (game.phase !== 'playing') return;
    soundEngine.playSelect();
    setSelectedIds((prev) =>
      prev.includes(card.id) ? prev.filter((id) => id !== card.id) : [...prev, card.id],
    );
  };

  const handlePlaySelected = () => {
    if (!playValidation || !playValidation.ok) return;
    const next = playCards(game, 0, selectedIds);
    if (playValidation.combo.isBomb) {
      soundEngine.playBomb();
    } else {
      soundEngine.playCard();
    }
    if (
      (next.phase === 'round_summary' || next.phase === 'match_over') &&
      next.lastRoundBreakdown &&
      next.lastRoundBreakdown.roundTotal.our > next.lastRoundBreakdown.roundTotal.opp
    ) {
      soundEngine.playVictory();
    }
    setSelectedIds([]);
    onUpdateGame(next);
  };

  const handleQuickBombInterrupt = (bomb: Combination) => {
    const next = playCards(game, 0, bomb.cards.map((c) => c.id));
    soundEngine.playBomb();
    setSelectedIds([]);
    setDismissedBombKey('');
    onUpdateGame(next);
  };

  const handlePass = () => {
    if (!passValidation.ok) return;
    const next = passTurn(game, 0);
    if (next.trick.currentCombo === null) {
      soundEngine.playTrickWin();
    } else {
      soundEngine.playPass();
    }
    setSelectedIds([]);
    onUpdateGame(next);
  };

  const handleWishSelect = (wishRank: number | null) => {
    soundEngine.playSelect();
    onUpdateGame(selectWish(game, wishRank));
  };

  const handleDragonGift = (recipient: Seat) => {
    soundEngine.playTrickWin();
    const next = resolveDragonGift(game, recipient);
    if (
      (next.phase === 'round_summary' || next.phase === 'match_over') &&
      next.lastRoundBreakdown &&
      next.lastRoundBreakdown.roundTotal.our > next.lastRoundBreakdown.roundTotal.opp
    ) {
      soundEngine.playVictory();
    }
    onUpdateGame(next);
  };

  const handleNextRound = () => {
    soundEngine.playCard();
    setOpenedSummaryKey(null);
    onUpdateGame(startNextRound(game));
  };

  /** 좌석의 현재 등수 정보 계산 (1~4등 또는 원투 미완주) */
  const getSeatRankInfo = (
    seat: Seat,
  ): { rankNumber: number | null; label: string; isLastUnfinished: boolean } => {
    const idx = game.finishOrder.indexOf(seat);
    if (idx >= 0) {
      return {
        rankNumber: idx + 1,
        label: isRoundEnded ? `${idx + 1}등` : `${idx + 1}등 완주`,
        isLastUnfinished: isRoundEnded && idx === 3,
      };
    }
    if (isRoundEnded) {
      return {
        rankNumber: null,
        label: '미완주',
        isLastUnfinished: true,
      };
    }
    return {
      rankNumber: null,
      label: '',
      isLastUnfinished: false,
    };
  };

  const formatSignedPts = (pts: number): string => (pts > 0 ? `+${pts}점` : `${pts}점`);

  /** 라운드 종료 복기 화면에서 앞면 공개할 AI 좌석 목록 (파트너 → 왼쪽 → 오른쪽 순) */
  const revealedAiSeats = useMemo<Array<1 | 2 | 3>>(() => {
    if (!isRoundEndReview) return [];
    return ([2, 3, 1] as const).filter((seat) => game.hands[seat].length > 0);
  }, [isRoundEndReview, game.hands]);

  /** 정산 모달에 표시할 4인 순위 순서 (완주 순서 → 미완주 좌석) */
  const rankedSeatsForSummary = useMemo<Seat[]>(() => {
    if (!game.lastRoundBreakdown) return [...ALL_SEATS];
    const order = game.lastRoundBreakdown.finishOrder;
    const rest = ALL_SEATS.filter((s) => !order.includes(s));
    return [...order, ...rest];
  }, [game.lastRoundBreakdown]);

  const getExchangeBadge = (cardId: string): string | undefined => {
    if (game.phase !== 'exchange') return undefined;
    if (exchangeSlots.left?.id === cardId) return '← 좌측';
    if (exchangeSlots.partner?.id === cardId) return '↑ 파트너';
    if (exchangeSlots.right?.id === cardId) return '→ 우측';
    return undefined;
  };

  const trickPoints = sumCardPoints(game.trick.pile);
  const myTurn = game.phase === 'playing' && game.currentTurn === 0;
  const exchangeReady =
    exchangeSlots.left !== null &&
    exchangeSlots.partner !== null &&
    exchangeSlots.right !== null;

  /** 좌·우·상단 상대/파트너의 남은 장수만큼 카드 뒷면 일부를 테두리에 배치 (라운드 종료 복기 중에는 앞면 공개하므로 숨김) */
  const renderEdgeFan = (seat: 1 | 2 | 3, edge: 'top' | 'left' | 'right') => {
    if (isRoundEndReview) return null;
    const count = game.hands[seat].length;
    if (count === 0) return null;
    const tichu = game.tichuCalls[seat];
    const tichuClass =
      tichu === 'grand' ? 'is-tichu-grand' : tichu === 'small' ? 'is-tichu-small' : '';

    return (
      <div
        className={`edge-fan edge-fan--${edge} ${tichuClass}`}
        data-testid={`edge-fan-${seat}`}
        data-card-count={count}
        aria-hidden="true"
      >
        {Array.from({ length: count }).map((_, idx) => (
          <span key={idx} className="edge-fan__card">
            <img
              src={`${base}${cardDir}/card-back.webp`}
              alt=""
              className="edge-fan__img"
              draggable={false}
            />
          </span>
        ))}
      </div>
    );
  };

  /** 미니멀 AI 좌석 배지 렌더러 */
  const renderAiSeat = (seat: 1 | 2 | 3, positionClass: string) => {
    const count = game.hands[seat].length;
    const isTurn = game.phase === 'playing' && game.currentTurn === seat;
    const tichu = game.tichuCalls[seat];
    const hasPassed =
      game.phase === 'playing' &&
      game.trick.currentCombo !== null &&
      game.trick.passedSeats.includes(seat);
    const finishIdx = game.finishOrder.indexOf(seat);
    const rankInfo = getSeatRankInfo(seat);
    const isLastPlayer =
      (game.phase === 'playing' || isRoundEndReview) &&
      game.trick.lastPlayer === seat &&
      game.trick.currentCombo !== null;

    const playStyle = game.playStyles?.[seat] ?? 'balanced';
    const tichuClass =
      tichu === 'grand' ? 'is-tichu-grand' : tichu === 'small' ? 'is-tichu-small' : '';

    return (
      <div
        className={`seat-panel ${positionClass} ${isTurn ? 'is-active-turn' : ''} ${
          seat === 2 ? 'is-partner' : 'is-opponent'
        } ${tichuClass}`}
        data-testid={`seat-panel-${seat}`}
      >
        <div className="seat-panel__top">
          <span className="seat-panel__name">{SEAT_NAMES_KO[seat]}</span>
          <span className="seat-panel__diff">
            {DIFF_LABEL_KO[game.difficulties[seat]]}·{STYLE_LABEL_KO[playStyle]}
          </span>
        </div>

        <div className="seat-panel__bottom">
          {isRoundEnded ? (
            <>
              <span
                className={`rank-pill rank-pill--${rankInfo.rankNumber ?? 4}`}
                data-testid={`seat-rank-${seat}`}
              >
                {rankInfo.label}
              </span>
              {count > 0 && <span className="seat-panel__count">{count}장 남음</span>}
            </>
          ) : (
            <span
              className={`seat-panel__count ${
                finishIdx < 0 && count > 0 && count <= 3 ? 'is-low' : ''
              }`}
            >
              {finishIdx >= 0 ? `${finishIdx + 1}등 완주` : `${count}장`}
            </span>
          )}

          {tichu !== 'none' && (
            <span className={`pill pill--tichu ${tichu === 'grand' ? 'is-grand' : ''}`}>
              {tichu === 'grand' ? '라지 티츄' : '스몰 티츄'}
            </span>
          )}
          {hasPassed && finishIdx < 0 && <span className="pill pill--pass">패스</span>}
          {isLastPlayer && (finishIdx < 0 || isRoundEndReview) && (
            <span className="pill pill--lead">{isRoundEndReview ? '마지막' : '우세'}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="game-layout" data-phase={game.phase}>
      {/* 상단 HUD: 점수판 · 라운드 · 소원 · 설정 · 전적 */}
      <header className="game-header">
        <button
          type="button"
          className="icon-btn"
          onClick={onReturnHome}
          aria-label="홈으로 돌아가기"
          title="홈으로 (자동 저장됨)"
        >
          <Home size={18} />
        </button>

        <button
          type="button"
          className="scoreboard scoreboard--btn"
          onClick={() => setScoreHistoryOpen(true)}
          aria-label="전체 라운드 점수표 보기"
          title="전체 라운드 점수표 보기"
          data-testid="open-score-history-btn"
        >
          <div className="scoreboard__team is-our">
            <span className="scoreboard__label">우리 팀</span>
            <strong className="scoreboard__val" data-testid="score-our">
              {game.scores.our}
            </strong>
          </div>
          <div className="scoreboard__mid">
            <span className="scoreboard__round">R{game.roundNumber}</span>
            <span className="scoreboard__target">/ {TARGET_MATCH_SCORE}</span>
          </div>
          <div className="scoreboard__team is-opp">
            <span className="scoreboard__label">상대 팀</span>
            <strong className="scoreboard__val" data-testid="score-opp">
              {game.scores.opp}
            </strong>
          </div>
          <ChevronDown size={14} className="scoreboard__chevron" aria-hidden="true" />
        </button>

        <div className="game-header__right">
          {game.activeWish !== null && (
            <span className="wish-chip" data-testid="active-wish-badge">
              소원: {formatRank(game.activeWish)}
            </span>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            aria-label="게임 설정"
            title="게임 설정"
            data-testid="open-settings-btn"
          >
            <Settings size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenStats}
            aria-label="전적 통계 보기"
            title="전적 통계"
          >
            <BarChart3 size={17} />
          </button>
        </div>
      </header>

      {/* 4인 테이블 무대 */}
      <main className="table-arena">
        {renderAiSeat(2, 'seat-panel--top')}
        {renderAiSeat(3, 'seat-panel--left')}
        {renderAiSeat(1, 'seat-panel--right')}

        {/* 중앙 테이블 펠트 영역 */}
        <section className="table-center" aria-live="polite">
          {/* 상단(파트너) · 좌측(왼쪽 상대) · 우측(오른쪽 상대) 남은 장수 카드 뒷면 팬 */}
          {renderEdgeFan(2, 'top')}
          {renderEdgeFan(3, 'left')}
          {renderEdgeFan(1, 'right')}

          {/* 단계 1: 8장 선배분 → 라지 티츄 */}
          {game.phase === 'grand_tichu' && (
            <div className="phase-panel" data-testid="grand-tichu-panel">
              <p className="phase-panel__eyebrow">ROUND {game.roundNumber} · 8장 선배분</p>
              <h2 className="phase-panel__title">라지 티츄를 선언하시겠습니까?</h2>
              <p className="phase-panel__desc">
                아래 8장만 보고 결정합니다. 1등 완주 시 +200점, 실패 시 -200점입니다.
              </p>
              <div className="phase-panel__actions">
                <button
                  type="button"
                  className="btn btn--gold"
                  onClick={() => setPendingTichuConfirm('grand')}
                  data-testid="grand-tichu-yes"
                >
                  <Sparkles size={16} />
                  <span>라지 티츄 선언 (+200)</span>
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => handleGrandTichuDecision(false)}
                  data-testid="grand-tichu-no"
                >
                  선언 안 함 (6장 더 받기)
                </button>
              </div>
            </div>
          )}

          {/* 단계 2: 3장 교환 슬롯 */}
          {game.phase === 'exchange' && (
            <div className="phase-panel phase-panel--exchange" data-testid="exchange-panel">
              <p className="phase-panel__eyebrow">14장 배분 완료 · 카드 교환</p>
              <h2 className="phase-panel__title">3명에게 보낼 카드를 1장씩 선택하세요</h2>

              <div className="exchange-slots">
                {(
                  [
                    { key: 'left' as const, label: '← 왼쪽 상대', hint: '낮은 카드 추천' },
                    { key: 'partner' as const, label: '↑ 파트너', hint: '좋은 카드 추천' },
                    { key: 'right' as const, label: '→ 오른쪽 상대', hint: '낮은 카드 추천' },
                  ] as const
                ).map((slot) => {
                  const card = exchangeSlots[slot.key];
                  const isActive = activeSlot === slot.key;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      className={`exchange-slot ${isActive ? 'is-focused' : ''} ${
                        card ? 'is-filled' : ''
                      }`}
                      onClick={() => {
                        if (card) {
                          setExchangeSlots((prev) => ({ ...prev, [slot.key]: null }));
                        }
                        setActiveSlot(slot.key);
                      }}
                      data-testid={`exchange-slot-${slot.key}`}
                    >
                      <span className="exchange-slot__label">{slot.label}</span>
                      {card ? (
                        <div className="exchange-slot__card">
                          <CardView card={card} theme={prefs.cardTheme} size="sm" />
                        </div>
                      ) : (
                        <span className="exchange-slot__empty">{slot.hint}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="phase-panel__actions">
                {userCanSmallTichu && (
                  <button
                    type="button"
                    className="btn btn--gold-outline"
                    onClick={() => setPendingTichuConfirm('small')}
                  >
                    스몰 티츄 (+100)
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!exchangeReady}
                  onClick={handleConfirmExchange}
                  data-testid="exchange-confirm-btn"
                >
                  교환 완료
                </button>
              </div>
            </div>
          )}

          {/* 단계 3~5: 본 게임 테이블 트릭 및 라운드 종료 직전 복기 화면 표시 */}
          {(game.phase === 'playing' ||
            game.phase === 'wish_select' ||
            game.phase === 'dragon_gift' ||
            game.phase === 'exchange_review' ||
            isRoundEnded) && (
            <div className={`trick-stage ${isRoundEndReview ? 'is-round-review' : ''}`}>
              {/* 현재 테이블 최상단 조합 + 트릭 바로 위·아래·좌·우 방향 화살표 */}
              <div className="trick-cards-area">
                {game.trick.currentCombo ? (
                  <div
                    key={`${game.roundNumber}-${game.trick.history.length}-${game.trick.lastPlayer}`}
                    className={`trick-combo-display trick-combo-display--from-${game.trick.lastPlayer ?? 0}`}
                    data-testid="table-combo"
                  >
                    <div className="trick-combo-wrap">
                      {game.trick.lastPlayer !== null && (
                        <div
                          className={`trick-owner-pointer trick-owner-pointer--seat-${game.trick.lastPlayer}`}
                          data-testid="trick-owner-pointer"
                          data-owner-seat={game.trick.lastPlayer}
                          aria-hidden="true"
                        >
                          <span className="trick-owner-pointer__arrow" />
                        </div>
                      )}
                      <div className="trick-combo-display__cards">
                        {game.trick.currentCombo.cards.map((card) => (
                          <CardView
                            key={card.id}
                            card={card}
                            theme={prefs.cardTheme}
                            size={isRoundEndReview ? 'sm' : 'md'}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="trick-combo-display__caption">
                      <span className="trick-combo-display__who">
                        {game.trick.lastPlayer !== null
                          ? `${SEAT_NAMES_KO[game.trick.lastPlayer]}${isRoundEndReview ? ' (마지막 플레이)' : ''}`
                          : ''}
                      </span>
                      <span className="trick-combo-display__type">
                        {formatComboLabel(
                          game.trick.currentCombo.type,
                          game.trick.currentCombo.mainRank,
                          game.trick.currentCombo.length,
                        )}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="trick-empty">
                    <span className="trick-empty__hint">
                      {game.phase === 'playing'
                        ? game.currentTurn === 0
                          ? '내 선공 차례입니다. 원하는 족보를 내세요.'
                          : `${SEAT_NAMES_KO[game.currentTurn]}의 선공을 기다리는 중...`
                        : isRoundEndReview
                          ? `${game.roundNumber}라운드가 종료되었습니다.`
                          : '새 트릭 준비 중'}
                    </span>
                  </div>
                )}
              </div>

              {/* 라운드 종료 직전 복기: 완주하지 못한 AI 플레이어의 남은 패를 앞면으로 공개 */}
              {isRoundEndReview && (
                <div className="revealed-hands" data-testid="round-end-revealed-hands">
                  {revealedAiSeats.length > 0 ? (
                    revealedAiSeats.map((seat) => {
                      const remainCards = sortCards(game.hands[seat], false);
                      const info = getSeatRankInfo(seat);
                      const teamClass = seat === 2 ? 'is-our' : 'is-opp';
                      return (
                        <div
                          key={seat}
                          className={`revealed-hand-box ${teamClass}`}
                          data-testid={`revealed-hand-${seat}`}
                        >
                          <div className="revealed-hand-box__head">
                            <span className="revealed-hand-box__name">{SEAT_NAMES_KO[seat]}</span>
                            <span className={`rank-pill rank-pill--${info.rankNumber ?? 4}`}>
                              {info.label}
                            </span>
                            <span className="revealed-hand-box__count">
                              남은 패 {remainCards.length}장
                            </span>
                          </div>
                          <div className="revealed-hand-box__cards">
                            {remainCards.map((card) => (
                              <CardView
                                key={card.id}
                                card={card}
                                theme={prefs.cardTheme}
                                size="sm"
                                disabled
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    myHand.length > 0 && (
                      <div className="revealed-hand-note">
                        나 ({getSeatRankInfo(0).label} · {myHand.length}장 남음) — 아래 내 손패를 확인하세요
                      </div>
                    )
                  )}
                </div>
              )}

              {/* 스마트 폭탄 끼어들기 2.8초 플로팅 바 */}
              {shouldOfferSmartBombPause && (
                <div className="bomb-interrupt-bar" data-testid="bomb-interrupt-bar">
                  <div className="bomb-interrupt-bar__progress" key={currentBombPlayKey} />
                  <div className="bomb-interrupt-bar__content">
                    <span className="bomb-interrupt-bar__title">
                      <Flame size={16} />
                      폭탄 끼어들기 가능!
                    </span>
                    <div className="bomb-interrupt-bar__btns">
                      {playableUserBombs.slice(0, 2).map((bomb, idx) => (
                        <button
                          key={`${bomb.type}-${bomb.mainRank}-${idx}`}
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() => handleQuickBombInterrupt(bomb)}
                          data-testid="quick-bomb-btn"
                        >
                          💥 {formatComboLabel(bomb.type, bomb.mainRank, bomb.length)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => setDismissedBombKey(currentBombPlayKey)}
                        data-testid="bomb-skip-btn"
                      >
                        넘기기
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 현재 진행 상황 안내 바 (내 카드 구역 바로 위에 고정 배치) */}
              <div className="trick-meta" data-testid="trick-meta">
                <span className="trick-meta__log" data-testid="action-log">
                  {game.lastActionText}
                </span>
                {prefs.showTrickPoints && game.trick.pile.length > 0 && (
                  <span className="trick-meta__pts" data-testid="trick-points-badge">
                    바닥 {game.trick.pile.length}장 ({trickPoints >= 0 ? `+${trickPoints}` : trickPoints}점)
                  </span>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* 하단 플레이어 조작 바 & 14장 손패 */}
      <footer
        className={`player-dock ${myTurn ? 'is-my-turn' : ''} ${
          game.tichuCalls[0] === 'grand'
            ? 'is-tichu-grand'
            : game.tichuCalls[0] === 'small'
              ? 'is-tichu-small'
              : ''
        }`}
      >
        {/* 상단 슬림 상태 바: 내 장수 · 정렬 · 실시간 족보 피드백 */}
        <div className="player-meta-bar">
          <div className="player-controls__left">
            <span className="my-seat-tag">
              나{' '}
              {isRoundEnded ? (
                <>
                  <span
                    className={`rank-pill rank-pill--${getSeatRankInfo(0).rankNumber ?? 4}`}
                    data-testid="seat-rank-0"
                  >
                    {getSeatRankInfo(0).label}
                  </span>
                  {myHand.length > 0 && ` (${myHand.length}장 남음)`}
                </>
              ) : game.finishOrder.includes(0) ? (
                `(${game.finishOrder.indexOf(0) + 1}등 완주)`
              ) : (
                `(${myHand.length}장)`
              )}
            </span>
            {game.tichuCalls[0] !== 'none' && (
              <span className={`pill pill--tichu ${game.tichuCalls[0] === 'grand' ? 'is-grand' : ''}`}>
                {game.tichuCalls[0] === 'grand' ? '라지 티츄' : '스몰 티츄'}
              </span>
            )}
            <button
              type="button"
              className="icon-btn icon-btn--compact"
              onClick={() => setSortDesc((prev) => !prev)}
              title={sortDesc ? '낮은 숫자부터 정렬' : '높은 숫자부터 정렬'}
              aria-label="패 정렬 방향 전환"
            >
              <ArrowDownUp size={15} />
              <span>{sortDesc ? '내림차순' : '오름차순'}</span>
            </button>
          </div>

          <div className="combo-status" aria-live="polite">
            {game.phase === 'playing' && selectedIds.length > 0 && playValidation && (
              playValidation.ok ? (
                <span className="combo-status__ok" data-testid="combo-preview-ok">
                  {playValidation.isBombInterrupt ? '💥 폭탄 끼어들기: ' : ''}
                  {formatComboLabel(
                    playValidation.combo.type,
                    playValidation.combo.mainRank,
                    playValidation.combo.length,
                  )}
                </span>
              ) : (
                <span className="combo-status__err" data-testid="combo-preview-err">
                  {detectedPreview
                    ? `${formatComboLabel(detectedPreview.type, detectedPreview.mainRank, detectedPreview.length)} — ${playValidation.reason}`
                    : playValidation.reason}
                </span>
              )
            )}
            {game.phase === 'playing' && selectedIds.length === 0 && myTurn && (
              <span
                className={
                  userWishObligated ? 'combo-status__wish-warn' : 'combo-status__turn'
                }
                data-testid="turn-status-hint"
              >
                {userWishObligated && game.activeWish !== null
                  ? `소원(${formatRank(game.activeWish)})을 반드시 내야 합니다`
                  : game.trick.currentCombo === null
                    ? '내 선공 차례'
                    : '내 차례'}
              </span>
            )}
          </div>
        </div>

        {/* 라운드 종료 복기 액션 바: 마지막 패·등수·남은 패 확인 후 사용자가 직접 정산 모달 진입 */}
        {isRoundEndReview && game.lastRoundBreakdown && (
          <div className="round-end-bar" data-testid="round-end-review-bar">
            <span className="round-end-bar__summary">
              {game.lastRoundBreakdown.oneTwoTeam
                ? `✨ ${game.lastRoundBreakdown.oneTwoTeam === 'our' ? '우리 팀' : '상대 팀'} 원투 달성!`
                : `${game.roundNumber}라운드 종료 · 마지막 상황을 확인하세요`}
            </span>
            <button
              type="button"
              className="btn btn--gold btn--play-main"
              onClick={() => {
                soundEngine.playSelect();
                setOpenedSummaryKey(currentRoundKey);
              }}
              data-testid="open-round-summary-btn"
            >
              {game.phase === 'match_over' ? '최종 결과 보기' : '라운드 정산 보기'}
            </button>
          </div>
        )}

        {/* 손패 바로 위 중앙 대형 액션 버튼 바 (패스 · 내기 · 스몰 티츄) */}
        {game.phase === 'playing' && (
          <div className="play-action-bar" data-testid="play-action-bar">
            {userCanSmallTichu && (
              <button
                type="button"
                className="btn btn--gold-outline btn--play-side"
                onClick={() => setPendingTichuConfirm('small')}
                data-testid="small-tichu-btn"
              >
                스몰 티츄
              </button>
            )}

            {!myTurn &&
              !shouldOfferSmartBombPause &&
              playableUserBombs.length > 0 && (
                <button
                  type="button"
                  className="btn btn--danger btn--play-side"
                  onClick={() => handleQuickBombInterrupt(playableUserBombs[0])}
                >
                  💥 폭탄
                </button>
              )}

            <button
              type="button"
              className="btn btn--secondary btn--play-main"
              disabled={!passValidation.ok}
              onClick={handlePass}
              title={!passValidation.ok ? passValidation.reason : '이번 트릭 패스'}
              data-testid="pass-btn"
            >
              패스
            </button>

            <button
              type="button"
              className={`btn btn--play-main ${
                playValidation?.ok && playValidation.combo.isBomb
                  ? 'btn--danger'
                  : 'btn--primary'
              }`}
              disabled={!playValidation?.ok}
              onClick={handlePlaySelected}
              data-testid="play-btn"
            >
              {playValidation?.ok && playValidation.combo.isBomb ? '폭탄 투하!' : '내기'}
            </button>
          </div>
        )}

        {/* 14장 손패 (세로: 2줄 깔끔 그리드 / 가로·PC: 1줄 테이블 배치) */}
        <div
          className={`hand-cards ${myHand.length <= 7 ? 'is-single-row' : 'is-two-rows'}`}
          style={{ '--hand-count': Math.max(1, myHand.length) } as React.CSSProperties}
          data-testid="player-hand"
        >
          {myHand.map((card) => {
            const isSelected =
              selectedIds.includes(card.id) ||
              (game.phase === 'exchange' &&
                (exchangeSlots.left?.id === card.id ||
                  exchangeSlots.partner?.id === card.id ||
                  exchangeSlots.right?.id === card.id));

            return (
              <CardView
                key={card.id}
                card={card}
                theme={prefs.cardTheme}
                selected={isSelected}
                size="lg"
                badge={getExchangeBadge(card.id)}
                disabled={game.phase !== 'playing' && game.phase !== 'exchange'}
                onClick={() => handleCardTogglePlay(card)}
              />
            );
          })}
        </div>
      </footer>

      {/* 모달 1: 교환으로 받은 카드 3장 확인 */}
      <ModalDialog
        open={game.phase === 'exchange_review' && game.myReceivedExchange !== null}
        title="교환으로 받은 카드"
        maxWidth="md"
      >
        {game.myReceivedExchange && (
          <div className="received-exchange">
            <p className="modal-lead">
              아래 3장의 카드를 받았습니다.{' '}
              <strong>{SEAT_NAMES_KO[game.currentTurn]}</strong>이(가) 참새를 보유해 먼저 시작합니다.
            </p>
            <div className="received-exchange__grid">
              <div className="received-item">
                <span className="received-item__from">← 왼쪽 상대에게서</span>
                <CardView card={game.myReceivedExchange.fromLeft} theme={prefs.cardTheme} size="md" />
              </div>
              <div className="received-item is-partner">
                <span className="received-item__from">↑ 파트너에게서</span>
                <CardView card={game.myReceivedExchange.fromPartner} theme={prefs.cardTheme} size="md" />
              </div>
              <div className="received-item">
                <span className="received-item__from">→ 오른쪽 상대에게서</span>
                <CardView card={game.myReceivedExchange.fromRight} theme={prefs.cardTheme} size="md" />
              </div>
            </div>
            <div className="dialog-footer">
              {userCanSmallTichu && (
                <button
                  type="button"
                  className="btn btn--gold-outline"
                  onClick={() => setPendingTichuConfirm('small')}
                >
                  스몰 티츄 선언 (+100)
                </button>
              )}
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleBeginPlayAfterReview}
                autoFocus
                data-testid="start-round-play-btn"
              >
                라운드 시작
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 모달 2: 참새 소원 숫자 선택 */}
      <ModalDialog
        open={game.phase === 'wish_select' && game.pendingWishSeat === 0}
        title="참새 소원 선택"
        maxWidth="sm"
      >
        <p className="modal-lead">
          다음 플레이어들이 반드시 내야 할 숫자를 지정하세요. (봉황으로는 소원을 대신할 수 없습니다)
        </p>
        <div className="wish-grid">
          {WISH_RANKS.map((rank) => (
            <button
              key={rank}
              type="button"
              className="wish-rank-btn"
              onClick={() => handleWishSelect(rank)}
              data-testid={`wish-rank-${rank}`}
            >
              {formatRank(rank)}
            </button>
          ))}
        </div>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => handleWishSelect(null)}
            data-testid="wish-rank-none"
          >
            소원 없음
          </button>
        </div>
      </ModalDialog>

      {/* 모달 3: 용 트릭 상대 양도 */}
      <ModalDialog
        open={game.phase === 'dragon_gift' && game.pendingDragonGift?.winner === 0}
        title="용(Dragon) 트릭 양도"
        maxWidth="sm"
      >
        {game.pendingDragonGift && (
          <div className="dragon-gift-modal">
            <p className="modal-lead">
              용으로 획득한 트릭(총 {game.pendingDragonGift.pile.length}장,{' '}
              <strong>+{sumCardPoints(game.pendingDragonGift.pile)}점</strong>)을 어느 상대에게
              넘겨주시겠습니까?
            </p>
            <p className="modal-tip">
              팁: 꼴찌가 모은 트릭은 1등 팀에게 넘어갑니다. 패가 많이 남은 상대에게 주는 편이 유리할 수 있습니다.
            </p>
            <div className="dragon-gift-choices">
              {([3, 1] as const).map((oppSeat) => {
                const remain = game.hands[oppSeat].length;
                const finishedIdx = game.finishOrder.indexOf(oppSeat);
                return (
                  <button
                    key={oppSeat}
                    type="button"
                    className="dragon-choice-btn"
                    onClick={() => handleDragonGift(oppSeat)}
                    data-testid={`dragon-gift-${oppSeat}`}
                  >
                    <strong>{SEAT_NAMES_KO[oppSeat]}</strong>
                    <span>
                      {finishedIdx >= 0 ? `${finishedIdx + 1}등 완주` : `남은 패 ${remain}장`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* 모달 4: 라운드 정산표 & 1000점 매치 최종 종료 */}
      <ModalDialog
        open={isSummaryModalOpen}
        title={
          game.phase === 'match_over'
            ? game.matchWinner === 'our'
              ? '매치 승리!'
              : '매치 종료'
            : `${game.roundNumber}라운드 정산`
        }
        maxWidth="lg"
      >
        {game.lastRoundBreakdown && (
          <div className="summary-modal" data-testid="round-summary-modal">
            {game.phase === 'match_over' && (
              <div
                className={`match-banner ${
                  game.matchWinner === 'our' ? 'is-win' : 'is-lose'
                }`}
              >
                <strong>
                  {game.matchWinner === 'our'
                    ? '축하합니다! 1000점 매치에서 승리했습니다.'
                    : '아쉽게 패배했습니다. 다음 매치에 도전해 보세요!'}
                </strong>
              </div>
            )}

            {game.lastRoundBreakdown.oneTwoTeam && (
              <div className="onetwo-banner">
                ✨{' '}
                {game.lastRoundBreakdown.oneTwoTeam === 'our' ? '우리 팀' : '상대 팀'} 원투(One-Two)
                달성! (+200점)
              </div>
            )}

            {/* 이번 라운드 1~4등 순위 및 플레이어별 획득 점수 (복기용) */}
            <div className="round-rankings" data-testid="round-rankings-section">
              <div className="round-rankings__head">
                <h2 className="round-rankings__title">라운드 순위 · 개인 획득 점수</h2>
                {game.lastRoundBreakdown.oneTwoTeam && (
                  <span className="round-rankings__sub">원투로 카드 점수 미반영 (참고용)</span>
                )}
              </div>
              <div className="round-rankings__list">
                {rankedSeatsForSummary.map((seat, idx) => {
                  const bd = game.lastRoundBreakdown!;
                  const isFinished = bd.finishOrder.includes(seat);
                  const isOneTwo = bd.oneTwoTeam !== null;
                  const rankNum = isFinished ? idx + 1 : null;
                  const rankText = rankNum !== null ? `${rankNum}등` : '미완주';
                  const team = getTeam(seat);
                  const tichuAdj = bd.tichuAdjustments.find((a) => a.seat === seat);
                  const sp = bd.seatPoints?.[seat];
                  const isFourthNormal = !isOneTwo && rankNum === 4;

                  return (
                    <div
                      key={seat}
                      className={`rank-row ${team === 'our' ? 'is-our' : 'is-opp'}`}
                      data-testid={`summary-rank-row-${seat}`}
                    >
                      <div className="rank-row__left">
                        <span className={`rank-pill rank-pill--${rankNum ?? 4}`}>{rankText}</span>
                        <span className="rank-row__name">{SEAT_NAMES_KO[seat]}</span>
                        <span className="rank-row__team">{team === 'our' ? '우리' : '상대'}</span>
                        {tichuAdj && (
                          <span
                            className={`rbadge ${tichuAdj.success ? 'rbadge--ok' : 'rbadge--fail'}`}
                          >
                            {tichuAdj.call === 'grand' ? '라지' : '스몰'}{' '}
                            {tichuAdj.success ? '✓' : '✗'}
                          </span>
                        )}
                      </div>

                      <div className="rank-row__right">
                        {sp ? (
                          <>
                            <span className="rank-row__pts">
                              트릭 <strong>{formatSignedPts(sp.wonTrickPoints)}</strong>
                            </span>
                            {isFourthNormal && (
                              <span className="rank-row__transfer">
                                {sp.wonTrickPoints !== 0 && '→ 1등 팀 이관'}
                                {sp.wonTrickPoints !== 0 && sp.remainingHandPoints !== 0 && ' · '}
                                {sp.remainingHandPoints !== 0 &&
                                  `남은 패 ${formatSignedPts(sp.remainingHandPoints)} → 상대 팀`}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="rank-row__pts">-</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <table className="score-table">
              <thead>
                <tr>
                  <th>항목</th>
                  <th className="is-our">우리 팀</th>
                  <th className="is-opp">상대 팀</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{game.lastRoundBreakdown.oneTwoTeam ? '원투 보너스' : '카드 점수'}</td>
                  <td>{game.lastRoundBreakdown.cardPoints.our}</td>
                  <td>{game.lastRoundBreakdown.cardPoints.opp}</td>
                </tr>
                {game.lastRoundBreakdown.tichuAdjustments.map((adj) => (
                  <tr key={`${adj.seat}-${adj.call}`}>
                    <td>
                      {SEAT_NAMES_KO[adj.seat]} {adj.call === 'grand' ? '라지' : '스몰'} 티츄 (
                      {adj.success ? '성공' : '실패'})
                    </td>
                    <td>{adj.team === 'our' ? (adj.delta > 0 ? `+${adj.delta}` : adj.delta) : '-'}</td>
                    <td>{adj.team === 'opp' ? (adj.delta > 0 ? `+${adj.delta}` : adj.delta) : '-'}</td>
                  </tr>
                ))}
                {(game.lastRoundBreakdown.bombsUsed?.our > 0 ||
                  game.lastRoundBreakdown.bombsUsed?.opp > 0) && (
                  <tr>
                    <td>폭탄 사용</td>
                    <td>
                      {game.lastRoundBreakdown.bombsUsed.our > 0
                        ? `💥 ${game.lastRoundBreakdown.bombsUsed.our}회`
                        : '-'}
                    </td>
                    <td>
                      {game.lastRoundBreakdown.bombsUsed.opp > 0
                        ? `💥 ${game.lastRoundBreakdown.bombsUsed.opp}회`
                        : '-'}
                    </td>
                  </tr>
                )}
                <tr className="score-table__subtotal">
                  <td>이번 라운드 합계</td>
                  <td>
                    {game.lastRoundBreakdown.roundTotal.our >= 0
                      ? `+${game.lastRoundBreakdown.roundTotal.our}`
                      : game.lastRoundBreakdown.roundTotal.our}
                  </td>
                  <td>
                    {game.lastRoundBreakdown.roundTotal.opp >= 0
                      ? `+${game.lastRoundBreakdown.roundTotal.opp}`
                      : game.lastRoundBreakdown.roundTotal.opp}
                  </td>
                </tr>
                <tr className="score-table__total">
                  <td>누적 총점 (목표 1000)</td>
                  <td className="is-our">{game.lastRoundBreakdown.cumulativeScores.our}</td>
                  <td className="is-opp">{game.lastRoundBreakdown.cumulativeScores.opp}</td>
                </tr>
              </tbody>
            </table>

            {/* 전체 라운드별 기록표 */}
            <div className="summary-history-section">
              <h2 className="summary-history-section__title">전체 라운드 기록</h2>
              <RoundScoreTable game={game} />
            </div>

            {game.phase === 'round_summary' &&
              game.scores.our >= TARGET_MATCH_SCORE &&
              game.scores.our === game.scores.opp && (
                <p className="tie-notice">
                  1000점 이상 동점이므로 연장 라운드를 진행합니다!
                </p>
              )}

            <div className="dialog-footer dialog-footer--between">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setOpenedSummaryKey(null)}
                data-testid="review-table-btn"
              >
                테이블 다시 보기
              </button>
              <div className="dialog-footer__actions">
                {game.phase === 'match_over' ? (
                  <>
                    <button type="button" className="btn btn--secondary" onClick={onReturnHome}>
                      홈으로
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={onStartNewMatch}
                      autoFocus
                    >
                      새 매치 시작
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={handleNextRound}
                    autoFocus
                    data-testid="next-round-btn"
                  >
                    다음 라운드 시작
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalDialog>
      {/* 모달 5: 게임 중 상단 점수판 클릭 시 여는 전체 라운드 점수표 */}
      <ScoreHistoryModal
        open={scoreHistoryOpen}
        game={game}
        onClose={() => setScoreHistoryOpen(false)}
      />

      {/* 모달 6: 스몰 / 라지 티츄 선언 확인 (오터치 방지) */}
      <ModalDialog
        open={pendingTichuConfirm !== null}
        title={pendingTichuConfirm === 'grand' ? '라지 티츄 선언 확인' : '스몰 티츄 선언 확인'}
        dismissible
        onClose={() => setPendingTichuConfirm(null)}
        maxWidth="sm"
      >
        <p className="modal-lead">
          {pendingTichuConfirm === 'grand'
            ? '정말 라지 티츄를 선언하시겠습니까? 1등 완주 시 +200점, 실패 시 -200점이 적용됩니다.'
            : '정말 스몰 티츄를 선언하시겠습니까? 1등 완주 시 +100점, 실패 시 -100점이 적용됩니다.'}
        </p>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => setPendingTichuConfirm(null)}
            data-testid="tichu-cancel-btn"
          >
            취소
          </button>
          <button
            type="button"
            className="btn btn--gold btn--sm"
            onClick={() => {
              const kind = pendingTichuConfirm;
              setPendingTichuConfirm(null);
              if (kind === 'grand') {
                handleGrandTichuDecision(true);
              } else if (kind === 'small') {
                handleDeclareSmallTichu();
              }
            }}
            data-testid="tichu-confirm-btn"
          >
            선언 확정
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
